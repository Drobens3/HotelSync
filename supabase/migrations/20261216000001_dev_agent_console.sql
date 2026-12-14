-- HotelSync Phase 6 / migration 20261216000001: Development Agent Console (Team A only).
-- Author: Nova (agent-console-engineer). Review required: Vera (security), Quinn (QA).
-- Design: docs/AGENT_CONSOLE.md, ADR-004/005/006/011/013, Vera's interview section 4.
--
-- Rules enforced here:
--   * Only profiles.platform_role = 'super_admin' can read any dev_* row (RLS via private.is_super_admin()).
--   * Clients have NO insert/update/delete privilege on dev_change_proposals: every write goes
--     through a public security-invoker wrapper that calls a private security-definer implementation, which
--     re-checks super_admin itself (ADR-011 pattern). Conversations/messages are insert-only for the super_admin.
--   * Approval is bound to the SHA-256 of the stored canonical payload, single-use and expiring (24 h).
--   * Nothing in this file references hotel tables: development agents never touch guest/hotel data.

-- ---------------------------------------------------------------- helper
-- private.is_super_admin() is defined in 20261215000001_pii_lockdown_and_helpers.sql (Ellis); reused here.

create function private.require_super_admin()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if not private.is_super_admin() then
    raise exception 'super_admin required' using errcode = '42501';
  end if;
  return v_uid;
end $$;
revoke all on function private.require_super_admin() from public, anon, authenticated;

-- ---------------------------------------------------------------- conversations + messages
create table public.dev_agent_conversations (
  id          uuid primary key default gen_random_uuid(),
  agent_id    text not null check (agent_id ~ '^[a-z][a-z0-9-]{1,63}$'),
  title       text not null check (char_length(title) between 1 and 120),
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index dev_agent_conversations_created_idx on public.dev_agent_conversations (created_by, created_at desc);

create table public.dev_agent_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.dev_agent_conversations (id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) between 1 and 100000),
  proposal_id     uuid,
  created_by      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at      timestamptz not null default now()
);
create index dev_agent_messages_conv_idx on public.dev_agent_messages (conversation_id, created_at);

-- ---------------------------------------------------------------- proposals
create table public.dev_change_proposals (
  id                uuid primary key default gen_random_uuid(),
  agent_id          text not null check (agent_id ~ '^[a-z][a-z0-9-]{1,63}$'),
  conversation_id   uuid references public.dev_agent_conversations (id) on delete set null,
  title             text not null check (char_length(title) between 1 and 120),
  summary           text not null check (char_length(summary) between 1 and 4000),
  -- [{path, action: create|update, content, base_sha: blob sha at base commit or null}]
  files             jsonb not null check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) between 1 and 5),
  -- Exact bytes that were hashed. files/title/summary/base_commit_sha are derived from it by the RPC.
  canonical_payload text not null check (octet_length(canonical_payload) <= 600000),
  proposal_sha256   text not null check (proposal_sha256 ~ '^[0-9a-f]{64}$'),
  base_commit_sha   text check (base_commit_sha ~ '^[0-9a-f]{40}$'),
  status            text not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected', 'committed', 'failed', 'stale', 'expired')),
  expires_at        timestamptz not null default now() + interval '24 hours',
  created_by        uuid not null references auth.users (id),
  created_at        timestamptz not null default now(),
  approved_by       uuid references auth.users (id),
  approved_at       timestamptz,
  rejected_by       uuid references auth.users (id),
  rejected_at       timestamptz,
  commit_sha        text check (commit_sha ~ '^[0-9a-f]{40}$'),
  commit_url        text check (commit_url is null or commit_url ~ '^https://'),
  failure_reason    text check (failure_reason is null or char_length(failure_reason) <= 300),
  deploy_state      text check (deploy_state is null or deploy_state ~ '^[a-z_]{1,32}$'),
  deploy_url        text check (deploy_url is null or deploy_url ~ '^https://'),
  updated_at        timestamptz not null default now()
);
create index dev_change_proposals_created_idx on public.dev_change_proposals (created_at desc);
create trigger dev_change_proposals_touch before update on public.dev_change_proposals
  for each row execute function private.touch_updated_at();

alter table public.dev_agent_messages
  add constraint dev_agent_messages_proposal_fk foreign key (proposal_id) references public.dev_change_proposals (id) on delete set null;

-- Usage/budget (ADR-013): reuses public.ai_usage (agent_kind = 'dev') and public.ai_spend_today('dev')
-- from 20261215000005_ai_usage.sql (Ellis). Only record_dev_ai_usage below is added here.

-- ---------------------------------------------------------------- privileges + RLS
alter table public.dev_agent_conversations enable row level security;
alter table public.dev_agent_messages      enable row level security;
alter table public.dev_change_proposals    enable row level security;

revoke all on public.dev_agent_conversations, public.dev_agent_messages,
              public.dev_change_proposals from anon, authenticated;
grant select, insert on public.dev_agent_conversations to authenticated;
grant select, insert on public.dev_agent_messages to authenticated;
grant select on public.dev_change_proposals to authenticated;

create policy dev_conv_select on public.dev_agent_conversations for select to authenticated
  using ((select private.is_super_admin()) and created_by = (select auth.uid()));
create policy dev_conv_insert on public.dev_agent_conversations for insert to authenticated
  with check ((select private.is_super_admin()) and created_by = (select auth.uid()));

create policy dev_msg_select on public.dev_agent_messages for select to authenticated
  using ((select private.is_super_admin()) and created_by = (select auth.uid()));
create policy dev_msg_insert on public.dev_agent_messages for insert to authenticated
  with check (
    (select private.is_super_admin()) and created_by = (select auth.uid())
    and exists (select 1 from public.dev_agent_conversations c
                where c.id = conversation_id and c.created_by = (select auth.uid()))
    and (proposal_id is null or exists (select 1 from public.dev_change_proposals p
                where p.id = proposal_id and p.conversation_id = dev_agent_messages.conversation_id))
  );

create policy dev_prop_select on public.dev_change_proposals for select to authenticated
  using ((select private.is_super_admin()));

-- ---------------------------------------------------------------- RPC implementations (definer, private)
create function private.dev_create_proposal_impl(p_conversation_id uuid, p_canonical text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_super_admin();
  v_doc   jsonb;
  v_file  jsonb;
  v_files jsonb;
  v_id    uuid;
  v_sha   text;
  v_exp   timestamptz;
  v_conv_agent text;
begin
  if p_canonical is null or octet_length(p_canonical) > 600000 then
    raise exception 'proposal payload too large' using errcode = '22023';
  end if;
  begin
    v_doc := p_canonical::jsonb;
  exception when others then
    raise exception 'proposal payload is not JSON' using errcode = '22023';
  end;
  if jsonb_typeof(v_doc) <> 'object' or jsonb_typeof(v_doc -> 'files') <> 'array'
     or jsonb_typeof(v_doc -> 'title') <> 'string' or jsonb_typeof(v_doc -> 'summary') <> 'string'
     or jsonb_typeof(v_doc -> 'agent_id') <> 'string' then
    raise exception 'invalid proposal payload' using errcode = '22023';
  end if;
  v_files := v_doc -> 'files';
  if jsonb_array_length(v_files) not between 1 and 5 then
    raise exception 'a proposal must change 1-5 files' using errcode = '22023';
  end if;
  -- Defence in depth only: the authoritative allow-list lives in netlify/lib/allowlist.ts and is
  -- re-checked before approval and before commit.
  for v_file in select * from jsonb_array_elements(v_files) loop
    if jsonb_typeof(v_file -> 'path') <> 'string' or jsonb_typeof(v_file -> 'content') <> 'string'
       or (v_file ->> 'action') not in ('create', 'update')
       or (v_file ->> 'path') !~ '^[A-Za-z0-9_][A-Za-z0-9_./-]{0,199}$'
       or (v_file ->> 'path') ~ '(^|/)\.\.?(/|$)'
       or (v_file ->> 'path') ~* '(^|/)(\.env|\.github|\.claude|supabase|netlify)(/|$|\.)' then
      raise exception 'invalid file entry in proposal' using errcode = '22023';
    end if;
  end loop;
  if v_doc ? 'base_commit_sha' and v_doc -> 'base_commit_sha' <> 'null'::jsonb
     and (v_doc ->> 'base_commit_sha') !~ '^[0-9a-f]{40}$' then
    raise exception 'invalid base commit sha' using errcode = '22023';
  end if;
  if p_conversation_id is not null then
    select agent_id into v_conv_agent from public.dev_agent_conversations
    where id = p_conversation_id and created_by = v_uid;
    if v_conv_agent is null or v_conv_agent <> (v_doc ->> 'agent_id') then
      raise exception 'conversation not found' using errcode = 'P0002';
    end if;
  end if;

  v_sha := encode(sha256(convert_to(p_canonical, 'UTF8')), 'hex');
  insert into public.dev_change_proposals
    (agent_id, conversation_id, title, summary, files, canonical_payload, proposal_sha256, base_commit_sha, created_by)
  values (v_doc ->> 'agent_id', p_conversation_id, left(v_doc ->> 'title', 120), left(v_doc ->> 'summary', 4000),
          v_files, p_canonical, v_sha, nullif(v_doc ->> 'base_commit_sha', ''), v_uid)
  returning id, expires_at into v_id, v_exp;

  perform private.write_audit(null, v_uid, 'dev_proposal.created', 'dev_change_proposal', v_id,
    jsonb_build_object('agent_id', v_doc ->> 'agent_id', 'sha256', v_sha, 'base_commit_sha', v_doc ->> 'base_commit_sha',
                       'paths', (select jsonb_agg(f ->> 'path') from jsonb_array_elements(v_files) f)));
  return jsonb_build_object('id', v_id, 'proposal_sha256', v_sha, 'expires_at', v_exp, 'status', 'pending');
end $$;
revoke all on function private.dev_create_proposal_impl(uuid, text) from public, anon;
grant execute on function private.dev_create_proposal_impl(uuid, text) to authenticated;

-- Atomic, single-use approval bound to the exact payload hash. Returns {ok, reason?, proposal?}.
create function private.dev_approve_proposal_impl(p_id uuid, p_sha256 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_super_admin();
  v_row public.dev_change_proposals;
  v_cur public.dev_change_proposals;
begin
  update public.dev_change_proposals p
     set status = 'approved', approved_by = v_uid, approved_at = now()
   where p.id = p_id
     and p.status = 'pending'
     and p.expires_at > now()
     and p_sha256 is not null
     and p.proposal_sha256 = p_sha256
     and encode(sha256(convert_to(p.canonical_payload, 'UTF8')), 'hex') = p_sha256
  returning * into v_row;

  if found then
    perform private.write_audit(null, v_uid, 'dev_proposal.approved', 'dev_change_proposal', p_id,
      jsonb_build_object('sha256', p_sha256, 'base_commit_sha', v_row.base_commit_sha));
    return jsonb_build_object('ok', true, 'proposal', to_jsonb(v_row));
  end if;

  -- Explain the refusal. Nothing was changed by the UPDATE above.
  select * into v_cur from public.dev_change_proposals where id = p_id;
  if v_cur.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  elsif v_cur.status <> 'pending' then
    perform private.write_audit(null, v_uid, 'dev_proposal.approve_refused', 'dev_change_proposal', p_id,
      jsonb_build_object('reason', 'not_pending', 'status', v_cur.status));
    return jsonb_build_object('ok', false, 'reason', 'not_pending', 'status', v_cur.status);
  elsif v_cur.expires_at <= now() then
    update public.dev_change_proposals set status = 'expired' where id = p_id and status = 'pending';
    perform private.write_audit(null, v_uid, 'dev_proposal.expired', 'dev_change_proposal', p_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'reason', 'expired');
  else
    perform private.write_audit(null, v_uid, 'dev_proposal.approve_refused', 'dev_change_proposal', p_id,
      jsonb_build_object('reason', 'hash_mismatch'));
    return jsonb_build_object('ok', false, 'reason', 'hash_mismatch');
  end if;
end $$;
revoke all on function private.dev_approve_proposal_impl(uuid, text) from public, anon;
grant execute on function private.dev_approve_proposal_impl(uuid, text) to authenticated;

create function private.dev_reject_proposal_impl(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_super_admin();
  v_status text;
begin
  update public.dev_change_proposals
     set status = 'rejected', rejected_by = v_uid, rejected_at = now()
   where id = p_id and status = 'pending'
  returning status into v_status;
  if found then
    perform private.write_audit(null, v_uid, 'dev_proposal.rejected', 'dev_change_proposal', p_id, '{}'::jsonb);
    return jsonb_build_object('ok', true);
  end if;
  select status into v_status from public.dev_change_proposals where id = p_id;
  return jsonb_build_object('ok', false, 'reason', case when v_status is null then 'not_found' else 'not_pending' end, 'status', v_status);
end $$;
revoke all on function private.dev_reject_proposal_impl(uuid) from public, anon;
grant execute on function private.dev_reject_proposal_impl(uuid) to authenticated;

-- Outcome of the GitHub step. Only an APPROVED proposal can move on, and only once.
create function private.dev_record_outcome_impl(p_id uuid, p_status text, p_commit_sha text, p_commit_url text, p_failure text, p_deploy_state text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_super_admin();
begin
  if p_status not in ('committed', 'failed', 'stale') then
    raise exception 'invalid outcome' using errcode = '22023';
  end if;
  if p_status = 'committed' and p_commit_sha is null then
    raise exception 'commit sha required' using errcode = '22023';
  end if;
  update public.dev_change_proposals
     set status = p_status,
         commit_sha = case when p_status = 'committed' then p_commit_sha end,
         commit_url = case when p_status = 'committed' then p_commit_url end,
         failure_reason = case when p_status <> 'committed' then left(p_failure, 300) end,
         deploy_state = case when p_status = 'committed' then p_deploy_state end
   where id = p_id and status = 'approved';
  if not found then
    raise exception 'proposal is not awaiting a commit outcome' using errcode = 'P0001';
  end if;
  perform private.write_audit(null, v_uid, 'dev_proposal.' || p_status, 'dev_change_proposal', p_id,
    jsonb_build_object('commit_sha', p_commit_sha, 'failure', left(p_failure, 300)));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function private.dev_record_outcome_impl(uuid, text, text, text, text, text) from public, anon;
grant execute on function private.dev_record_outcome_impl(uuid, text, text, text, text, text) to authenticated;

create function private.dev_set_deploy_state_impl(p_id uuid, p_state text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_super_admin();
begin
  update public.dev_change_proposals set deploy_state = p_state, deploy_url = coalesce(p_url, deploy_url)
   where id = p_id and status = 'committed' and deploy_state is distinct from p_state;
  if found then
    perform private.write_audit(null, v_uid, 'dev_proposal.deploy_state', 'dev_change_proposal', p_id,
      jsonb_build_object('state', p_state));
  end if;
end $$;
revoke all on function private.dev_set_deploy_state_impl(uuid, text, text) from public, anon;
grant execute on function private.dev_set_deploy_state_impl(uuid, text, text) to authenticated;

-- Cache tokens are not columns of ai_usage; they are included in the cost computed by the function.
create function private.dev_record_usage_impl(p_agent_id text, p_model text, p_input int, p_output int, p_cost bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_super_admin();
begin
  if p_agent_id !~ '^[a-z][a-z0-9-]{1,63}$' then
    raise exception 'invalid agent id' using errcode = '22023';
  end if;
  perform private.record_ai_usage(null, v_uid, 'dev', p_agent_id, p_model, p_input, p_output, p_cost);
end $$;
revoke all on function private.dev_record_usage_impl(text, text, int, int, bigint) from public, anon;
grant execute on function private.dev_record_usage_impl(text, text, int, int, bigint) to authenticated;

-- ---------------------------------------------------------------- public invoker wrappers (PostgREST)
create function public.create_dev_proposal(p_conversation_id uuid, p_canonical text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.dev_create_proposal_impl(p_conversation_id, p_canonical);
$$;
create function public.approve_proposal(p_id uuid, p_sha256 text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.dev_approve_proposal_impl(p_id, p_sha256);
$$;
create function public.reject_proposal(p_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.dev_reject_proposal_impl(p_id);
$$;
create function public.record_proposal_outcome(p_id uuid, p_status text, p_commit_sha text, p_commit_url text, p_failure text, p_deploy_state text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.dev_record_outcome_impl(p_id, p_status, p_commit_sha, p_commit_url, p_failure, p_deploy_state);
$$;
create function public.set_proposal_deploy_state(p_id uuid, p_state text, p_url text)
returns void language sql security invoker set search_path = '' as $$
  select private.dev_set_deploy_state_impl(p_id, p_state, p_url);
$$;
create function public.record_dev_ai_usage(p_agent_id text, p_model text, p_input int, p_output int, p_cost bigint)
returns void language sql security invoker set search_path = '' as $$
  select private.dev_record_usage_impl(p_agent_id, p_model, p_input, p_output, p_cost);
$$;

revoke all on function public.create_dev_proposal(uuid, text) from public, anon;
revoke all on function public.approve_proposal(uuid, text) from public, anon;
revoke all on function public.reject_proposal(uuid) from public, anon;
revoke all on function public.record_proposal_outcome(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.set_proposal_deploy_state(uuid, text, text) from public, anon;
revoke all on function public.record_dev_ai_usage(text, text, int, int, bigint) from public, anon;
grant execute on function public.create_dev_proposal(uuid, text) to authenticated;
grant execute on function public.approve_proposal(uuid, text) to authenticated;
grant execute on function public.reject_proposal(uuid) to authenticated;
grant execute on function public.record_proposal_outcome(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.set_proposal_deploy_state(uuid, text, text) to authenticated;
grant execute on function public.record_dev_ai_usage(text, text, int, int, bigint) to authenticated;
