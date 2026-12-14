-- HotelSync Phase 4 / migration 5: AI usage ledger for budget checks (ADR-013). No AI calls exist yet.
-- Rows are inserted only by private.record_ai_usage (definer; NO client EXECUTE). Amounts are USD micros (1e-6 USD).

create table public.ai_usage (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null,
  agent_kind      text not null check (agent_kind in ('hotel','dev')),
  agent_id        text not null check (char_length(agent_id) between 1 and 80),
  model           text not null check (char_length(model) between 1 and 80),
  input_tokens    integer not null check (input_tokens >= 0),
  output_tokens   integer not null check (output_tokens >= 0),
  cost_usd_micros bigint  not null check (cost_usd_micros >= 0),
  created_at      timestamptz not null default now(),
  -- hotel agents always run for an organization; development agents are platform-level.
  check ((agent_kind = 'hotel') = (organization_id is not null))
);
create index ai_usage_org_created_idx on public.ai_usage (organization_id, created_at desc) where organization_id is not null;
create index ai_usage_kind_created_idx on public.ai_usage (agent_kind, created_at desc);
create index ai_usage_user_idx on public.ai_usage (user_id) where user_id is not null;

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (
    (organization_id is not null and (select private.is_org_member(organization_id)))
    or (agent_kind = 'dev' and (select private.is_super_admin()))
  );

create function private.record_ai_usage(
  p_org uuid, p_user uuid, p_kind text, p_agent_id text, p_model text,
  p_input_tokens int, p_output_tokens int, p_cost_usd_micros bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.ai_usage (organization_id, user_id, agent_kind, agent_id, model, input_tokens, output_tokens, cost_usd_micros)
  values (p_org, p_user, p_kind, p_agent_id, p_model, p_input_tokens, p_output_tokens, p_cost_usd_micros)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function private.record_ai_usage(uuid, uuid, text, text, text, int, int, bigint) from public, anon, authenticated;

-- Spend since 00:00 UTC today, in USD micros. SECURITY INVOKER: RLS limits what the caller can see
-- (org members see their organization's hotel usage; only super_admin sees 'dev' usage).
create function public.ai_spend_today(p_kind text, p_org uuid default null)
returns bigint language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('hotel','dev') then
    raise exception 'invalid agent kind' using errcode = '22023';
  end if;
  if p_kind = 'hotel' and p_org is null then
    raise exception 'organization is required for hotel agents' using errcode = '22023';
  end if;
  return coalesce((
    select sum(u.cost_usd_micros) from public.ai_usage u
    where u.agent_kind = p_kind
      and (p_kind = 'dev' or u.organization_id = p_org)
      and u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'), 0)::bigint;
end $$;
revoke all on function public.ai_spend_today(text, uuid) from public, anon;
grant execute on function public.ai_spend_today(text, uuid) to authenticated;
