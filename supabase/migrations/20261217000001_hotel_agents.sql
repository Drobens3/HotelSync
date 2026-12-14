-- HotelSync Phase 5 / migration 20261217000001: hotel operations agent runtime (Team B).
-- Author: Alex (full-stack-engineer, runtime instance). Review required: Vera (security), Quinn (QA).
-- Design: docs/AI_AGENTS.md "Runtime", ADR-003, ADR-011, ADR-013, ADR-014, ADR-015.
--
-- Rules enforced here (in the database, not only in the Function):
--   * Clients have NO insert/update/delete privilege on any hotel_agent_* table. Every write goes through a
--     public SECURITY INVOKER wrapper -> private SECURITY DEFINER implementation that re-checks membership and role.
--   * A proposal can only carry one of the 10 agent write tools. adjust_folio, record_refund and every override
--     flag are NOT agent tools and cannot be stored.
--   * args_sha256 is computed by the database from the stored (tool, organization, property, agent, args), so the
--     hash an approver confirms is the hash of exactly what will run. Args are immutable after insert.
--   * Approval is atomic (row lock), single-use, expiring (15 min) and hash-bound; the approver's role must be in the
--     tool's approver roles (mirrors hotel-agents/tools.json; a Vitest test keeps both in sync).
--   * Conversations are visible only to their creator and to owner/manager; messages that carry guest PII are
--     additionally visible only to roles that may read guest data (ADR-014).
--   * private.record_ai_usage stays unreachable by clients; public.record_ai_usage is a validated invoker wrapper (ADR-015).

-- ---------------------------------------------------------------- tool -> roles mapping (write tools only)
create function private.hotel_tool_roles(p_tool text) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select case p_tool
    when 'create_reservation' then array['owner','manager','front_desk']
    when 'cancel_reservation' then array['owner','manager','front_desk']
    when 'mark_no_show' then array['owner','manager','front_desk']
    when 'assign_room' then array['owner','manager','front_desk']
    when 'check_in' then array['owner','manager','front_desk']
    when 'check_out' then array['owner','manager','front_desk']
    when 'post_charge' then array['owner','manager','front_desk','accountant']
    when 'record_payment' then array['owner','manager','front_desk','accountant']
    when 'update_room_status' then array['owner','manager','front_desk','housekeeping']
    when 'complete_housekeeping_task' then array['owner','manager','front_desk','housekeeping']
    else null end;
$$;
revoke all on function private.hotel_tool_roles(text) from public, anon;
grant execute on function private.hotel_tool_roles(text) to authenticated;

create function private.hotel_tool_approvers(p_tool text) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select case p_tool
    when 'create_reservation' then array['owner','manager','front_desk']
    when 'cancel_reservation' then array['owner','manager','front_desk']
    when 'mark_no_show' then array['owner','manager','front_desk']
    when 'assign_room' then array['owner','manager','front_desk']
    when 'check_in' then array['owner','manager','front_desk']
    when 'check_out' then array['owner','manager','front_desk']
    when 'post_charge' then array['owner','manager','front_desk','accountant']
    when 'record_payment' then array['owner','manager','accountant']
    when 'update_room_status' then array['owner','manager','front_desk','housekeeping']
    when 'complete_housekeeping_task' then array['owner','manager','front_desk','housekeeping']
    else null end;
$$;
revoke all on function private.hotel_tool_approvers(text) from public, anon;
grant execute on function private.hotel_tool_approvers(text) to authenticated;

-- ---------------------------------------------------------------- tables
create table public.hotel_agent_conversations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id     uuid not null references public.properties (id) on delete cascade,
  agent_id        text not null check (agent_id ~ '^[a-z][a-z0-9-]{1,63}$'),
  created_by      uuid not null references auth.users (id) on delete cascade,
  created_at      timestamptz not null default now()
);
create index hotel_agent_conversations_org_idx on public.hotel_agent_conversations (organization_id, created_at desc);
create index hotel_agent_conversations_user_idx on public.hotel_agent_conversations (created_by, created_at desc);

create table public.hotel_agent_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.hotel_agent_conversations (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  role            text not null check (role in ('user', 'assistant', 'tool')),
  content         jsonb not null check (octet_length(content::text) <= 65536),
  contains_pii    boolean not null default false,
  created_at      timestamptz not null default now()
);
create index hotel_agent_messages_conv_idx on public.hotel_agent_messages (conversation_id, created_at);

create table public.hotel_agent_proposals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id     uuid not null references public.properties (id) on delete cascade,
  conversation_id uuid not null references public.hotel_agent_conversations (id) on delete cascade,
  agent_id        text not null check (agent_id ~ '^[a-z][a-z0-9-]{1,63}$'),
  tool            text not null check (tool in ('create_reservation', 'cancel_reservation', 'mark_no_show', 'assign_room', 'check_in', 'check_out', 'post_charge', 'record_payment', 'update_room_status', 'complete_housekeeping_task')),
  args            jsonb not null check (jsonb_typeof(args) = 'object' and octet_length(args::text) <= 4000),
  args_sha256     text not null check (args_sha256 ~ '^[0-9a-f]{64}$'),
  summary         text not null check (char_length(summary) between 1 and 500),
  status          text not null default 'pending'
                  check (status in ('pending', 'approved', 'rejected', 'executed', 'failed', 'expired')),
  expires_at      timestamptz not null default now() + interval '15 minutes',
  created_by      uuid not null references auth.users (id),
  created_at      timestamptz not null default now(),
  decided_by      uuid references auth.users (id),
  decided_at      timestamptz,
  result          jsonb check (result is null or octet_length(result::text) <= 8192)
);
create index hotel_agent_proposals_org_idx on public.hotel_agent_proposals (organization_id, created_at desc);
create index hotel_agent_proposals_conv_idx on public.hotel_agent_proposals (conversation_id);

-- ---------------------------------------------------------------- RLS (select only; all writes via RPC)
alter table public.hotel_agent_conversations enable row level security;
alter table public.hotel_agent_messages enable row level security;
alter table public.hotel_agent_proposals enable row level security;
revoke all on public.hotel_agent_conversations, public.hotel_agent_messages, public.hotel_agent_proposals from anon, authenticated;
grant select on public.hotel_agent_conversations, public.hotel_agent_messages, public.hotel_agent_proposals to authenticated;

create policy hotel_agent_conversations_select on public.hotel_agent_conversations for select to authenticated
  using (
    (select private.is_org_member(organization_id))
    and (created_by = (select auth.uid()) or (select private.has_org_role(organization_id, array['owner','manager'])))
  );

create policy hotel_agent_messages_select on public.hotel_agent_messages for select to authenticated
  using (
    (select private.is_org_member(organization_id))
    and (not contains_pii or (select private.can_read_guest_data(organization_id)))
    and exists (
      select 1 from public.hotel_agent_conversations c
      where c.id = conversation_id
        and (c.created_by = (select auth.uid()) or (select private.has_org_role(c.organization_id, array['owner','manager'])))
    )
  );

-- Can the caller approve this tool in this organization? (used by the proposals policy and the approve RPC)
create function private.can_approve_hotel_tool(p_org uuid, p_tool text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
      and m.role = any (coalesce(private.hotel_tool_approvers(p_tool), array[]::text[]))
  );
$$;
revoke all on function private.can_approve_hotel_tool(uuid, text) from public, anon;
grant execute on function private.can_approve_hotel_tool(uuid, text) to authenticated;

create policy hotel_agent_proposals_select on public.hotel_agent_proposals for select to authenticated
  using (
    (select private.is_org_member(organization_id))
    and (
      created_by = (select auth.uid())
      or (select private.has_org_role(organization_id, array['owner','manager']))
      or (select private.can_approve_hotel_tool(organization_id, tool))
    )
  );

-- ---------------------------------------------------------------- conversation + message writes
create function private.create_hotel_agent_conversation_impl(p_org uuid, p_property uuid, p_agent_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); v_id uuid;
begin
  if p_org is null or p_property is null or p_agent_id is null or p_agent_id !~ '^[a-z][a-z0-9-]{1,63}$' then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  if private.caller_role(p_org) is null
     or not exists (select 1 from public.properties p where p.id = p_property and p.organization_id = p_org) then
    raise exception 'property not found' using errcode = 'P0002';
  end if;
  insert into public.hotel_agent_conversations (organization_id, property_id, agent_id, created_by)
  values (p_org, p_property, p_agent_id, v_uid) returning id into v_id;
  return v_id;
end $$;
revoke all on function private.create_hotel_agent_conversation_impl(uuid, uuid, text) from public, anon;
grant execute on function private.create_hotel_agent_conversation_impl(uuid, uuid, text) to authenticated;
create function public.create_hotel_agent_conversation(p_org uuid, p_property uuid, p_agent_id text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_hotel_agent_conversation_impl(p_org, p_property, p_agent_id);
$$;
revoke all on function public.create_hotel_agent_conversation(uuid, uuid, text) from public, anon;
grant execute on function public.create_hotel_agent_conversation(uuid, uuid, text) to authenticated;

create function private.add_hotel_agent_message_impl(p_conversation uuid, p_role text, p_content jsonb, p_contains_pii boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); c public.hotel_agent_conversations; v_id uuid;
begin
  select * into c from public.hotel_agent_conversations where id = p_conversation;
  if not found or c.created_by <> v_uid or private.caller_role(c.organization_id) is null then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  if p_role is null or p_role not in ('user', 'assistant', 'tool') or p_content is null then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  insert into public.hotel_agent_messages (conversation_id, organization_id, role, content, contains_pii)
  values (c.id, c.organization_id, p_role, p_content, coalesce(p_contains_pii, false)) returning id into v_id;
  return v_id;
end $$;
revoke all on function private.add_hotel_agent_message_impl(uuid, text, jsonb, boolean) from public, anon;
grant execute on function private.add_hotel_agent_message_impl(uuid, text, jsonb, boolean) to authenticated;
create function public.add_hotel_agent_message(p_conversation uuid, p_role text, p_content jsonb, p_contains_pii boolean default false)
returns uuid language sql security invoker set search_path = '' as $$
  select private.add_hotel_agent_message_impl(p_conversation, p_role, p_content, p_contains_pii);
$$;
revoke all on function public.add_hotel_agent_message(uuid, text, jsonb, boolean) from public, anon;
grant execute on function public.add_hotel_agent_message(uuid, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------- audit of read-tool calls
create function private.record_hotel_agent_tool_call_impl(p_conversation uuid, p_tool text, p_args_sha256 text, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); c public.hotel_agent_conversations;
begin
  select * into c from public.hotel_agent_conversations where id = p_conversation;
  if not found or c.created_by <> v_uid or private.caller_role(c.organization_id) is null then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  if p_tool is null or p_tool !~ '^[a-z_]{1,40}$' or p_status is null or p_status not in ('ok', 'error', 'refused')
     or p_args_sha256 is null or p_args_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  perform private.write_audit(c.organization_id, v_uid, 'hotel_agent.tool_call', 'hotel_agent_conversation', c.id,
    jsonb_build_object('agent_id', c.agent_id, 'tool', p_tool, 'args_sha256', p_args_sha256, 'status', p_status));
end $$;
revoke all on function private.record_hotel_agent_tool_call_impl(uuid, text, text, text) from public, anon;
grant execute on function private.record_hotel_agent_tool_call_impl(uuid, text, text, text) to authenticated;
create function public.record_hotel_agent_tool_call(p_conversation uuid, p_tool text, p_args_sha256 text, p_status text)
returns void language sql security invoker set search_path = '' as $$
  select private.record_hotel_agent_tool_call_impl(p_conversation, p_tool, p_args_sha256, p_status);
$$;
revoke all on function public.record_hotel_agent_tool_call(uuid, text, text, text) from public, anon;
grant execute on function public.record_hotel_agent_tool_call(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------- proposals
create function private.create_hotel_proposal_impl(p_conversation uuid, p_tool text, p_args jsonb, p_summary text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  c public.hotel_agent_conversations;
  v_role text;
  v_sha text;
  r public.hotel_agent_proposals;
begin
  select * into c from public.hotel_agent_conversations where id = p_conversation;
  if not found or c.created_by <> v_uid then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  v_role := private.caller_role(c.organization_id);
  if v_role is null then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  if p_tool is null or private.hotel_tool_roles(p_tool) is null then
    raise exception 'tool cannot be proposed by an agent' using errcode = '22023';
  end if;
  if not (v_role = any (private.hotel_tool_roles(p_tool))) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if p_args is null or jsonb_typeof(p_args) <> 'object' or octet_length(p_args::text) > 4000
     or p_summary is null or char_length(p_summary) not between 1 and 500 then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  v_sha := encode(sha256(convert_to(jsonb_build_object(
      'tool', p_tool, 'organization_id', c.organization_id, 'property_id', c.property_id,
      'agent_id', c.agent_id, 'args', p_args)::text, 'UTF8')), 'hex');
  insert into public.hotel_agent_proposals (organization_id, property_id, conversation_id, agent_id, tool, args, args_sha256, summary, created_by)
  values (c.organization_id, c.property_id, c.id, c.agent_id, p_tool, p_args, v_sha, p_summary, v_uid)
  returning * into r;
  perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_created', 'hotel_agent_proposal', r.id,
    jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool, 'args_sha256', r.args_sha256, 'expires_at', r.expires_at));
  return to_jsonb(r);
end $$;
revoke all on function private.create_hotel_proposal_impl(uuid, text, jsonb, text) from public, anon;
grant execute on function private.create_hotel_proposal_impl(uuid, text, jsonb, text) to authenticated;
create function public.create_hotel_proposal(p_conversation uuid, p_tool text, p_args jsonb, p_summary text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.create_hotel_proposal_impl(p_conversation, p_tool, p_args, p_summary);
$$;
revoke all on function public.create_hotel_proposal(uuid, text, jsonb, text) from public, anon;
grant execute on function public.create_hotel_proposal(uuid, text, jsonb, text) to authenticated;

-- Atomic single-use approval: the row lock serialises concurrent approvals, so the second caller sees
-- status 'approved' and fails. Returns the approved proposal (the caller then executes the mapped RPC as itself).
create function private.approve_hotel_proposal_impl(p_id uuid, p_sha256 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); r public.hotel_agent_proposals;
begin
  select * into r from public.hotel_agent_proposals where id = p_id for update;
  if not found or private.caller_role(r.organization_id) is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if not private.can_approve_hotel_tool(r.organization_id, r.tool) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'proposal is not pending' using errcode = 'P0001';
  end if;
  if r.expires_at <= now() then
    raise exception 'proposal has expired' using errcode = 'P0001';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_sha256 <> r.args_sha256 then
    raise exception 'approval does not match the proposal' using errcode = 'P0001';
  end if;
  update public.hotel_agent_proposals set status = 'approved', decided_by = v_uid, decided_at = now()
  where id = r.id returning * into r;
  perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_approved', 'hotel_agent_proposal', r.id,
    jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool, 'args_sha256', r.args_sha256));
  return to_jsonb(r);
end $$;
revoke all on function private.approve_hotel_proposal_impl(uuid, text) from public, anon;
grant execute on function private.approve_hotel_proposal_impl(uuid, text) to authenticated;
create function public.approve_hotel_proposal(p_id uuid, p_sha256 text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.approve_hotel_proposal_impl(p_id, p_sha256);
$$;
revoke all on function public.approve_hotel_proposal(uuid, text) from public, anon;
grant execute on function public.approve_hotel_proposal(uuid, text) to authenticated;

-- A raise rolls back, so the 'expired' state is recorded by this separate call (any member who may approve).
create function private.expire_hotel_proposal_impl(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); r public.hotel_agent_proposals;
begin
  select * into r from public.hotel_agent_proposals where id = p_id for update;
  if not found or private.caller_role(r.organization_id) is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if r.status = 'pending' and r.expires_at <= now() then
    update public.hotel_agent_proposals set status = 'expired' where id = r.id;
    perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_expired', 'hotel_agent_proposal', r.id,
      jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool));
    return 'expired';
  end if;
  return r.status;
end $$;
revoke all on function private.expire_hotel_proposal_impl(uuid) from public, anon;
grant execute on function private.expire_hotel_proposal_impl(uuid) to authenticated;
create function public.expire_hotel_proposal(p_id uuid)
returns text language sql security invoker set search_path = '' as $$
  select private.expire_hotel_proposal_impl(p_id);
$$;
revoke all on function public.expire_hotel_proposal(uuid) from public, anon;
grant execute on function public.expire_hotel_proposal(uuid) to authenticated;

create function private.reject_hotel_proposal_impl(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); r public.hotel_agent_proposals;
begin
  select * into r from public.hotel_agent_proposals where id = p_id for update;
  if not found or private.caller_role(r.organization_id) is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if not (r.created_by = v_uid or private.can_approve_hotel_tool(r.organization_id, r.tool)) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'proposal is not pending' using errcode = 'P0001';
  end if;
  update public.hotel_agent_proposals set status = 'rejected', decided_by = v_uid, decided_at = now()
  where id = r.id returning * into r;
  perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_rejected', 'hotel_agent_proposal', r.id,
    jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool, 'args_sha256', r.args_sha256));
  return to_jsonb(r);
end $$;
revoke all on function private.reject_hotel_proposal_impl(uuid) from public, anon;
grant execute on function private.reject_hotel_proposal_impl(uuid) to authenticated;
create function public.reject_hotel_proposal(p_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.reject_hotel_proposal_impl(p_id);
$$;
revoke all on function public.reject_hotel_proposal(uuid) from public, anon;
grant execute on function public.reject_hotel_proposal(uuid) to authenticated;

-- Only the approver may record the outcome, and only for an 'approved' proposal.
create function private.mark_hotel_proposal_result_impl(p_id uuid, p_status text, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); r public.hotel_agent_proposals;
begin
  if p_status is null or p_status not in ('executed', 'failed') then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  select * into r from public.hotel_agent_proposals where id = p_id for update;
  if not found or private.caller_role(r.organization_id) is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if r.decided_by is distinct from v_uid then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if r.status <> 'approved' then
    raise exception 'proposal is not approved' using errcode = 'P0001';
  end if;
  if p_result is not null and octet_length(p_result::text) > 8192 then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  update public.hotel_agent_proposals set status = p_status, result = p_result where id = r.id returning * into r;
  perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_' || p_status, 'hotel_agent_proposal', r.id,
    jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool, 'args_sha256', r.args_sha256));
  return to_jsonb(r);
end $$;
revoke all on function private.mark_hotel_proposal_result_impl(uuid, text, jsonb) from public, anon;
grant execute on function private.mark_hotel_proposal_result_impl(uuid, text, jsonb) to authenticated;
create function public.mark_hotel_proposal_result(p_id uuid, p_status text, p_result jsonb default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.mark_hotel_proposal_result_impl(p_id, p_status, p_result);
$$;
revoke all on function public.mark_hotel_proposal_result(uuid, text, jsonb) from public, anon;
grant execute on function public.mark_hotel_proposal_result(uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------- ADR-015: record AI usage as the user
create function private.record_ai_usage_impl(
  p_kind text, p_org uuid, p_agent_id text, p_model text, p_input_tokens int, p_output_tokens int, p_cost_usd_micros bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth();
begin
  if p_kind is null or p_kind not in ('hotel', 'dev') then
    raise exception 'invalid agent kind' using errcode = '22023';
  end if;
  if p_input_tokens is null or p_output_tokens is null or p_cost_usd_micros is null
     or p_input_tokens < 0 or p_output_tokens < 0 or p_cost_usd_micros < 0
     or p_input_tokens > 100000000 or p_output_tokens > 100000000 or p_cost_usd_micros > 100000000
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
create function public.record_ai_usage(
  p_kind text, p_organization_id uuid, p_agent_id text, p_model text, p_input_tokens int, p_output_tokens int, p_cost_usd_micros bigint)
returns uuid language sql security invoker set search_path = '' as $$
  select private.record_ai_usage_impl(p_kind, p_organization_id, p_agent_id, p_model, p_input_tokens, p_output_tokens, p_cost_usd_micros);
$$;
revoke all on function public.record_ai_usage(text, uuid, text, text, int, int, bigint) from public, anon;
grant execute on function public.record_ai_usage(text, uuid, text, text, int, int, bigint) to authenticated;
