-- Security review fixes (Vera, Phases 4-7 review, 2026-12-14).
--   M2 (mitigation): public.record_ai_usage now bounds each record by realistic per-call limits, checks that the
--       cost is consistent with the token counts, and rate-limits records per user. A member can still add
--       plausible fake usage within those limits; the full fix (server-signed recording) is an open owner decision.
--   M3: audit_logs are readable only by roles that may read guest data (owner, manager, front_desk, accountant);
--       housekeeping and viewer no longer see reasons/amounts in audit details (ADR-014).
--   L2: completing an 'inspect' task as housekeeping no longer jumps a dirty room to inspected.

-- ---------------------------------------------------------------- M3
drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (organization_id is not null and (select private.can_read_guest_data(organization_id)));

-- ---------------------------------------------------------------- M2
create or replace function private.record_ai_usage_impl(
  p_kind text, p_org uuid, p_agent_id text, p_model text, p_input_tokens int, p_output_tokens int, p_cost_usd_micros bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  v_recent int;
  v_max_in int := 200000;
  v_max_out int := 4096;
  v_max_cost bigint := 500000;
begin
  if p_kind is null or p_kind not in ('hotel', 'dev') then
    raise exception 'invalid agent kind' using errcode = '22023';
  end if;
  if p_kind = 'dev' then
    v_max_in := 1000000; v_max_out := 32000; v_max_cost := 5000000;
  end if;
  -- Per-call bounds. Hotel: <= 200k input tokens (incl. cache), <= 4096 output, <= 0.50 USD.
  -- Dev (super_admin only): <= 1M input, <= 32k output, <= 5 USD. Cost must not exceed what the most expensive
  -- model could charge for those tokens (5 micro-USD per input token incl. cache writes, 20 per output token).
  if p_input_tokens is null or p_output_tokens is null or p_cost_usd_micros is null
     or p_input_tokens < 0 or p_output_tokens < 0 or p_cost_usd_micros < 0
     or p_input_tokens > v_max_in or p_output_tokens > v_max_out or p_cost_usd_micros > v_max_cost
     or p_cost_usd_micros > p_input_tokens::bigint * 5 + p_output_tokens::bigint * 20 + 1
     or p_agent_id is null or char_length(p_agent_id) not between 1 and 80
     or p_model is null or char_length(p_model) not between 1 and 80 then
    raise exception 'invalid usage record' using errcode = '22023';
  end if;
  if p_kind = 'hotel' then
    if p_org is null then
      raise exception 'organization is required for hotel agents' using errcode = '22023';
    end if;
    if private.caller_role(p_org) is null then
      raise exception 'organization not found' using errcode = 'P0002';
    end if;
    -- Rate limit: one chat turn makes at most 6 model calls; 60 records per user per 10 minutes.
    select count(*) into v_recent from public.ai_usage u
     where u.user_id = v_uid and u.agent_kind = 'hotel' and u.created_at > now() - interval '10 minutes';
    if v_recent >= 60 then
      raise exception 'usage rate limit reached' using errcode = 'P0001';
    end if;
  else
    if p_org is not null then
      raise exception 'invalid usage record' using errcode = '22023';
    end if;
    if not private.is_super_admin() then
      raise exception 'insufficient privileges' using errcode = '42501';
    end if;
  end if;
  return private.record_ai_usage(p_org, v_uid, p_kind, p_agent_id, p_model, p_input_tokens, p_output_tokens, p_cost_usd_micros);
end $$;
revoke all on function private.record_ai_usage_impl(text, uuid, text, text, int, int, bigint) from public, anon;
grant execute on function private.record_ai_usage_impl(text, uuid, text, text, int, int, bigint) to authenticated;
create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at desc);

-- ---------------------------------------------------------------- L2
create or replace function private.complete_housekeeping_task_impl(p_task_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  t     public.housekeeping_tasks;
  v_new text;
  v_role text;
begin
  select * into t from public.housekeeping_tasks where id = p_task_id for update;
  v_role := private.authorize(t.organization_id, array['owner','manager','front_desk','housekeeping'], 'task not found');
  if t.status = 'done' then
    raise exception 'task is already completed' using errcode = 'P0001';
  end if;
  update public.housekeeping_tasks
     set status = 'done', completed_at = now(), completed_by = v_uid, started_at = coalesce(started_at, now()),
         assigned_to = coalesce(assigned_to, v_uid)
   where id = t.id;
  if t.task_type = 'clean' then
    update public.rooms set status = 'clean' where id = t.room_id and status = 'dirty' returning status into v_new;
  elsif t.task_type = 'inspect' then
    -- Vera L2: housekeeping may only inspect a CLEAN room (same rule as update_room_status: clean -> inspected).
    update public.rooms set status = 'inspected' where id = t.room_id
      and (status = 'clean' or (status = 'dirty' and v_role <> 'housekeeping')) returning status into v_new;
  end if;
  perform private.write_audit(t.organization_id, v_uid, 'housekeeping.task_completed', 'housekeeping_task', t.id,
    jsonb_build_object('property_id', t.property_id, 'room_id', t.room_id, 'task_type', t.task_type, 'room_status', v_new));
end $$;

