-- Signed AI usage with reserve-then-settle (owner decision 2026-12-14; closes Vera M2, and F2/F4 of her
-- second review). It enforces the daily caps in the database.
--
-- Before: any member could call public.record_ai_usage and add fake spend (bounded by migration 20261218000001).
-- Now:    usage rows are written only with an HMAC-SHA256 signature made by the Netlify Functions with
--         AI_USAGE_SIGNING_SECRET. The database holds the same secret in Supabase Vault (encrypted at rest) under
--         the name 'ai_usage_signing_secret'; the owner stores it once with supabase/manual/set-ai-usage-signing-secret.sql.
--         Browsers never see the secret, so a member can neither forge, replay nor stretch usage.
-- Flow per Claude call: public.reserve_ai_usage (signed: user, kind, organization, agent, model, worst possible
-- cost, the caps, a one-time nonce, issue time) BEFORE the call, then public.settle_ai_usage (signed: the
-- reservation and the real tokens and cost) after it. No reservation, no call.
-- Without the secret in Vault everything fails closed; the Functions also refuse to call Claude without it.

alter table public.ai_usage add column nonce uuid unique;
-- false while a call is in flight: the row then holds the worst possible cost reserved before the call.
alter table public.ai_usage add column settled boolean not null default true;

create function private.usage_signing_secret() returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'ai_usage_signing_secret' limit 1;
$$;
revoke all on function private.usage_signing_secret() from public, anon, authenticated;

-- Shared check for every signed usage payload: secret configured, exact-text HMAC, version, operation,
-- caller binding and a 5-minute issue window. Returns the parsed payload.
create function private.verified_usage_payload(p_payload text, p_signature text, p_op text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  v_secret text := private.usage_signing_secret();
  j jsonb;
  v_issued timestamptz;
begin
  if v_secret is null or char_length(v_secret) < 32 then
    raise exception 'usage signing is not configured' using errcode = '55000';
  end if;
  if p_payload is null or char_length(p_payload) > 2000 or p_signature is null or p_signature !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid usage signature' using errcode = '42501';
  end if;
  if encode(extensions.hmac(convert_to(p_payload, 'UTF8'), convert_to(v_secret, 'UTF8'), 'sha256'), 'hex') <> p_signature then
    raise exception 'invalid usage signature' using errcode = '42501';
  end if;
  begin
    j := p_payload::jsonb;
    v_issued := to_timestamp(((j ->> 'issued_at_ms')::bigint) / 1000.0);
  exception when others then
    raise exception 'invalid usage record' using errcode = '22023';
  end;
  if jsonb_typeof(j) is distinct from 'object' or (j ->> 'v') is distinct from '1' or (j ->> 'op') is distinct from p_op then
    raise exception 'invalid usage record' using errcode = '22023';
  end if;
  if (j ->> 'user_id') is distinct from v_uid::text then
    raise exception 'usage record belongs to another user' using errcode = '42501';
  end if;
  if v_issued is null or v_issued < now() - interval '5 minutes' or v_issued > now() + interval '1 minute' then
    raise exception 'usage record expired' using errcode = '22023';
  end if;
  return j;
end $$;
revoke all on function private.verified_usage_payload(text, text, text) from public, anon, authenticated;

-- RESERVE (Vera F2/F4, 2026-12-14): called BEFORE every Claude call. Under one lock per agent kind it checks the
-- rate limit and the caps the server signed (hotel: the organization cap and the platform-wide cap; dev: the
-- platform dev cap), counting every reservation still open, and inserts an unsettled row for the worst possible
-- cost. If anything fails, the Functions do not call Claude. A reservation that is never settled keeps its
-- worst possible cost, so failures over-count spend instead of losing it.
create function private.reserve_ai_usage_impl(p_payload text, p_signature text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := private.verified_usage_payload(p_payload, p_signature, 'reserve');
  v_uid uuid := auth.uid();
  v_kind text; v_org uuid; v_agent text; v_model text; v_max bigint; v_cap bigint; v_platform bigint; v_nonce uuid;
  v_kind_max bigint := 500000;
  v_recent int;
  v_spent bigint;
  v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_id uuid;
begin
  begin
    v_kind := j ->> 'kind';
    v_org := nullif(j ->> 'organization_id', '')::uuid;
    v_agent := j ->> 'agent_id';
    v_model := j ->> 'model';
    v_max := (j ->> 'max_cost_usd_micros')::bigint;
    v_cap := (j ->> 'cap_usd_micros')::bigint;
    v_platform := (j ->> 'platform_cap_usd_micros')::bigint;
    v_nonce := (j ->> 'nonce')::uuid;
  exception when others then
    raise exception 'invalid usage record' using errcode = '22023';
  end;
  if v_kind is null or v_kind not in ('hotel', 'dev') then
    raise exception 'invalid agent kind' using errcode = '22023';
  end if;
  if v_kind = 'dev' then
    v_kind_max := 5000000;
  end if;
  if v_nonce is null or v_max is null or v_max < 0 or v_max > v_kind_max
     or v_cap is null or v_cap < 0 or v_cap > 100000000
     or v_agent is null or char_length(v_agent) not between 1 and 80
     or v_model is null or char_length(v_model) not between 1 and 80 then
    raise exception 'invalid usage record' using errcode = '22023';
  end if;

  if v_kind = 'hotel' then
    if v_org is null then
      raise exception 'organization is required for hotel agents' using errcode = '22023';
    end if;
    if v_platform is null or v_platform < 0 or v_platform > 100000000 then
      raise exception 'invalid usage record' using errcode = '22023';
    end if;
    if private.caller_role(v_org) is null then
      raise exception 'organization not found' using errcode = 'P0002';
    end if;
  else
    if v_org is not null or v_platform is not null then
      raise exception 'invalid usage record' using errcode = '22023';
    end if;
    if not private.is_super_admin() then
      raise exception 'insufficient privileges' using errcode = '42501';
    end if;
  end if;

  -- One lock per kind: cap checks and the reservation are atomic, so concurrent calls cannot overshoot together.
  perform pg_advisory_xact_lock(hashtext('hotelsync.ai_usage.' || v_kind));

  select count(*) into v_recent from public.ai_usage u
   where u.user_id = v_uid and u.agent_kind = v_kind and u.created_at > now() - interval '10 minutes';
  if v_recent >= 60 then
    raise exception 'usage rate limit reached' using errcode = 'P0001';
  end if;

  if v_kind = 'hotel' then
    select coalesce(sum(u.cost_usd_micros), 0) into v_spent from public.ai_usage u
     where u.agent_kind = 'hotel' and u.organization_id = v_org and u.created_at >= v_day;
    if v_spent + v_max > v_cap then
      raise exception 'daily AI budget reached' using errcode = '53400';
    end if;
    select coalesce(sum(u.cost_usd_micros), 0) into v_spent from public.ai_usage u
     where u.agent_kind = 'hotel' and u.created_at >= v_day;
    if v_spent + v_max > v_platform then
      raise exception 'daily AI budget reached' using errcode = '53400';
    end if;
  else
    select coalesce(sum(u.cost_usd_micros), 0) into v_spent from public.ai_usage u
     where u.agent_kind = 'dev' and u.created_at >= v_day;
    if v_spent + v_max > v_cap then
      raise exception 'daily AI budget reached' using errcode = '53400';
    end if;
  end if;

  begin
    insert into public.ai_usage (organization_id, user_id, agent_kind, agent_id, model, input_tokens, output_tokens, cost_usd_micros, nonce, settled)
    values (v_org, v_uid, v_kind, v_agent, v_model, 0, 0, v_max, v_nonce, false)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'usage record already used' using errcode = '23505';
  end;
  return v_id;
end $$;
revoke all on function private.reserve_ai_usage_impl(text, text) from public, anon;
grant execute on function private.reserve_ai_usage_impl(text, text) to authenticated;

create function public.reserve_ai_usage(p_payload text, p_signature text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.reserve_ai_usage_impl(p_payload, p_signature);
$$;
revoke all on function public.reserve_ai_usage(text, text) from public, anon;
grant execute on function public.reserve_ai_usage(text, text) to authenticated;

-- SETTLE: called after the Claude call with the real usage. Only the caller's own open reservation, once.
create function private.settle_ai_usage_impl(p_payload text, p_signature text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := private.verified_usage_payload(p_payload, p_signature, 'settle');
  v_uid uuid := auth.uid();
  v_res uuid; v_in int; v_out int; v_cost bigint;
  v_kind text;
  v_max_in int := 200000; v_max_out int := 4096; v_max_cost bigint := 500000;
begin
  begin
    v_res := (j ->> 'reservation_id')::uuid;
    v_in := (j ->> 'input_tokens')::int;
    v_out := (j ->> 'output_tokens')::int;
    v_cost := (j ->> 'cost_usd_micros')::bigint;
  exception when others then
    raise exception 'invalid usage record' using errcode = '22023';
  end;
  select u.agent_kind into v_kind from public.ai_usage u
   where u.id = v_res and u.user_id = v_uid and not u.settled
   for update;
  if v_kind is null then
    raise exception 'reservation not found or already settled' using errcode = 'P0002';
  end if;
  if v_kind = 'dev' then
    v_max_in := 1000000; v_max_out := 32000; v_max_cost := 5000000;
  end if;
  if v_in is null or v_out is null or v_cost is null
     or v_in < 0 or v_out < 0 or v_cost < 0
     or v_in > v_max_in or v_out > v_max_out or v_cost > v_max_cost then
    raise exception 'invalid usage record' using errcode = '22023';
  end if;
  update public.ai_usage
     set input_tokens = v_in, output_tokens = v_out, cost_usd_micros = v_cost, settled = true
   where id = v_res;
  return v_res;
end $$;
revoke all on function private.settle_ai_usage_impl(text, text) from public, anon;
grant execute on function private.settle_ai_usage_impl(text, text) to authenticated;

create function public.settle_ai_usage(p_payload text, p_signature text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.settle_ai_usage_impl(p_payload, p_signature);
$$;
revoke all on function public.settle_ai_usage(text, text) from public, anon;
grant execute on function public.settle_ai_usage(text, text) to authenticated;

-- The unsigned recorders are removed: clients can no longer add usage without the server's signature.
drop function public.record_ai_usage(text, uuid, text, text, int, int, bigint);
drop function private.record_ai_usage_impl(text, uuid, text, text, int, int, bigint);
drop function public.record_dev_ai_usage(text, text, int, int, bigint);
drop function private.dev_record_usage_impl(text, text, int, int, bigint);
