-- Test helpers. Included at the start of every test transaction (\i _helpers.sql); the schema "t" is
-- created inside that transaction and disappears on ROLLBACK, so nothing persists in the database.
\set ON_ERROR_STOP on
\set VERBOSITY terse
set client_min_messages = notice;
\o /dev/null

create schema t;
grant usage on schema t to public;

create function t.u(n int) returns uuid language sql immutable as
$$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

create function t.mk_user(p_id uuid, p_email text, p_meta jsonb default '{}'::jsonb, p_app_meta jsonb default '{}'::jsonb)
returns void language sql as $$
  insert into auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values (p_id, 'authenticated', 'authenticated', p_email, p_meta, p_app_meta, now(), now());
$$;

-- Impersonate a signed-in user exactly as PostgREST does (role + JWT claims GUC).
create function t.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function t.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;

create function t.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

create function t.val(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  return v;
end $$;

create function t.eq(p_label text, p_actual text, p_expected text) returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'FAIL - %: expected [%] got [%]', p_label, p_expected, p_actual;
  end if;
  raise notice 'ok - %', p_label;
end $$;

-- Assert on the first column of a query: t.q_eq('label', 'select count(*) from ...', '0')
create function t.q_eq(p_label text, p_sql text, p_expected text) returns void language plpgsql as $$
begin
  perform t.eq(p_label, t.val(p_sql), p_expected);
end $$;

create function t.ok(p_label text, p_cond boolean) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL - %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;

-- The statement must fail and its message must match the ILIKE pattern.
create function t.throws(p_label text, p_sql text, p_like text) returns void language plpgsql as $$
declare m text := null;
begin
  begin
    execute p_sql;
  exception when others then
    m := sqlerrm;
  end;
  if m is null then
    raise exception 'FAIL - %: expected error like [%] but statement succeeded', p_label, p_like;
  end if;
  if m not ilike p_like then
    raise exception 'FAIL - %: error [%] does not match [%]', p_label, m, p_like;
  end if;
  raise notice 'ok - % (%)', p_label, left(m, 70);
end $$;

-- Create an org + property + owner directly (as admin), used by fixtures that need exact data.
create function t.mk_org(p_org uuid, p_prop uuid, p_owner uuid, p_name text default 'Fixture Org') returns void language plpgsql as $$
begin
  insert into public.organizations (id, name, slug, created_by) values (p_org, p_name, 'fx-' || p_org, p_owner);
  insert into public.organization_members (organization_id, user_id, role) values (p_org, p_owner, 'owner');
  insert into public.properties (id, organization_id, name, timezone, currency)
  values (p_prop, p_org, p_name || ' Property', 'America/New_York', 'USD');
end $$;

create function t.run(p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
end $$;
