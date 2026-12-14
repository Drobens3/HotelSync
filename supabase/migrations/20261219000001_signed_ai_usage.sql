-- Signed AI usage records (owner decision 2026-12-14, closes Vera M2) and a platform-wide hotel-agent cap (Vera M4).
--
-- Before: any member could call public.record_ai_usage and add fake spend (bounded by migration 20261218000001).
-- Now:    usage rows are accepted only with an HMAC-SHA256 signature made by the Netlify Functions with
--         AI_USAGE_SIGNING_SECRET. The database holds the same secret in Supabase Vault (encrypted at rest) under
--         the name 'ai_usage_signing_secret'; the owner stores it once with supabase/manual/set-ai-usage-signing-secret.sql.
--         Browsers never see the secret, so a member can no longer forge or replay usage.
-- The signed payload binds: the calling user (auth.uid()), kind, organization, agent, model, tokens, cost,
-- a one-time nonce (unique column) and the issue time (accepted for 5 minutes).
-- Without the secret in Vault, recording fails closed; the Functions also refuse to call Claude without it.

alter table public.ai_usage add column nonce uuid unique;

create function private.usage_signing_secret() returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'ai_usage_signing_secret' limit 1;
$$;
revoke all on function private.usage_signing_secret() from public, anon, authenticated;

create function private.record_ai_usage_signed_impl(p_payload text, p_signature text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  v_secret text := private.usage_signing_secret();
  v_expected text;
  j jsonb;
  v_kind text; v_org uuid; v_agent text; v_model text; v_in int; v_out int; v_cost bigint; v_nonce uuid; v_issued timestamptz;
  v_max_in int := 200000; v_max_out int := 4096; v_max_cost bigint := 500000;
  v_recent int;
  v_id uuid;
begin
  if v_secret is null or char_length(v_secret) < 32 then
    raise exception 'usage signing is not configured' using errcode = '55000';
  end if;
  if p_payload is null or char_length(p_payload) > 2000 or p_signature is null or p_signature !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid usage signature' using errcode = '42501';
  end if;
  v_expected := encode(extensions.hmac(convert_to(p_payload, 'UTF8'), convert_to(v_secret, 'UTF8'), 'sha256'), 'hex');
  if v_expected <> p_signature then
    raise exception 'invalid usage signature' using errcode = '42501';
  end if;

  begin
    j := p_payload::jsonb;
    v_kind := j ->> 'kind';
    v_org := nullif(j ->> 'organization_id', '')::uuid;
    v_agent := j ->> 'agent_id';
    v_model := j ->> 'model';
    v_in := (j ->> 'input_tokens')::int;
    v_out := (j ->> 'output_tokens')::int;
    v_cost := (j ->> 'cost_usd_micros')::bigint;
    v_nonce := (j ->> 'nonce')::uuid;
    v_issued := to_timestamp(((j ->> 'issued_at_ms')::bigint) / 1000.0);
  exception when others then
    raise exception 'invalid usage record' using errcode = '22023';
  end;

  if (j ->> 'v') is distinct from '1' then
    raise exception 'invalid usage record' using errcode = '22023';
  end if;
  if (j ->> 'user_id') is distinct from v_uid::text then
    raise exception 'usage record belongs to another user' using errcode = '42501';
  end if;
  if v_issued is null or v_issued < now() - interval '5 minutes' or v_issued > now() + interval '1 minute' then
    raise exception 'usage record expired' using errcode = '22023';
  end if;
  if v_kind is null or v_kind not in ('hotel', 'dev') then
    raise exception 'invalid agent kind' using errcode = '22023';
  end if;
  if v_kind = 'dev' then
    v_max_in := 1000000; v_max_out := 32000; v_max_cost := 5000000;
  end if;
  if v_nonce is null or v_in is null or v_out is null or v_cost is null
     or v_in < 0 or v_out < 0 or v_cost < 0
     or v_in > v_max_in or v_out > v_max_out or v_cost > v_max_cost
     or v_agent is null or char_length(v_agent) not between 1 and 80
     or v_model is null or char_length(v_model) not between 1 and 80 then
    raise exception 'invalid usage record' using errcode = '22023';
  end if;

  if v_kind = 'hotel' then
    if v_org is null then
      raise exception 'organization is required for hotel agents' using errcode = '22023';
    end if;
    if private.caller_role(v_org) is null then
      raise exception 'organization not found' using errcode = 'P0002';
    end if;
    select count(*) into v_recent from public.ai_usage u
     where u.user_id = v_uid and u.agent_kind = 'hotel' and u.created_at > now() - interval '10 minutes';
    if v_recent >= 60 then
      raise exception 'usage rate limit reached' using errcode = 'P0001';
    end if;
  else
    if v_org is not null then
      raise exception 'invalid usage record' using errcode = '22023';
    end if;
    if not private.is_super_admin() then
      raise exception 'insufficient privileges' using errcode = '42501';
    end if;
  end if;

  begin
    insert into public.ai_usage (organization_id, user_id, agent_kind, agent_id, model, input_tokens, output_tokens, cost_usd_micros, nonce)
    values (v_org, v_uid, v_kind, v_agent, v_model, v_in, v_out, v_cost, v_nonce)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'usage record already used' using errcode = '23505';
  end;
  return v_id;
end $$;
revoke all on function private.record_ai_usage_signed_impl(text, text) from public, anon;
grant execute on function private.record_ai_usage_signed_impl(text, text) to authenticated;

create function public.record_ai_usage_signed(p_payload text, p_signature text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.record_ai_usage_signed_impl(p_payload, p_signature);
$$;
revoke all on function public.record_ai_usage_signed(text, text) from public, anon;
grant execute on function public.record_ai_usage_signed(text, text) to authenticated;

-- The unsigned recorders are removed: clients can no longer add usage without the server's signature.
drop function public.record_ai_usage(text, uuid, text, text, int, int, bigint);
drop function private.record_ai_usage_impl(text, uuid, text, text, int, int, bigint);
drop function public.record_dev_ai_usage(text, text, int, int, bigint);
drop function private.dev_record_usage_impl(text, text, int, int, bigint);

-- Platform-wide hotel-agent cap (Vera M4): the owner pays for every tenant, so the Functions also check total
-- hotel-agent spend across ALL organizations. Members learn one bit (allowed or not), never other tenants' figures.
create function private.hotel_platform_budget_allows_impl(p_needed_micros bigint, p_cap_micros bigint)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_auth();
  if p_needed_micros is null or p_cap_micros is null or p_needed_micros < 0 or p_cap_micros < 0 then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  return coalesce((
    select sum(u.cost_usd_micros) from public.ai_usage u
    where u.agent_kind = 'hotel'
      and u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'), 0) + p_needed_micros <= p_cap_micros;
end $$;
revoke all on function private.hotel_platform_budget_allows_impl(bigint, bigint) from public, anon;
grant execute on function private.hotel_platform_budget_allows_impl(bigint, bigint) to authenticated;
create function public.hotel_platform_budget_allows(p_needed_micros bigint, p_cap_micros bigint)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.hotel_platform_budget_allows_impl(p_needed_micros, p_cap_micros);
$$;
revoke all on function public.hotel_platform_budget_allows(bigint, bigint) from public, anon;
grant execute on function public.hotel_platform_budget_allows(bigint, bigint) to authenticated;
