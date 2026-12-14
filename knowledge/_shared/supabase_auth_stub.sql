-- Local SIMULATION of the parts of Supabase Auth that RLS examples rely on.
-- Real Supabase provides the `auth` schema, `auth.users`, `auth.uid()` and the
-- `authenticated` / `anon` roles. Here we recreate minimal versions so the
-- examples can run on plain PostgreSQL 16. auth.uid() reads the `sub` claim from
-- the `request.jwt.claims` setting, which is how PostgREST passes the verified JWT.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text unique not null, raw_user_meta_data jsonb default '{}'::jsonb);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid
$$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
-- helper to "log in" as a user inside a transaction
create or replace function public.simulate_login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.simulate_login(uuid) to authenticated;
