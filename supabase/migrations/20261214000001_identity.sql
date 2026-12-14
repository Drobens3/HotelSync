-- HotelSync Phase 3 / migration 1: extensions, private schema, profiles.
-- Contract: docs/ARCHITECTURE.md sections 3-5; ADR-010/011/012.
-- Author: Ellis (database-engineer). Review: Vera (security), Quinn (QA).

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Non-exposed schema for helpers and security-definer implementations.
-- config.jsonc exposes only "public" and "graphql_public" through the Data API.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Never hand out privileges implicitly to anon / PUBLIC for future objects.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon;

-- Generic updated_at maintenance.
create function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.touch_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text check (display_name is null or char_length(display_name) between 1 and 80),
  platform_role text not null default 'user' check (platform_role in ('user', 'super_admin')),
  created_at    timestamptz not null default now()
);
comment on table public.profiles is 'One row per auth user. platform_role is set only by supabase/manual/promote-super-admin.sql.';

-- Trigger function: platform_role is ALWAYS the column default ('user').
-- raw_user_meta_data is attacker-controlled (sign-up payload) and is read only for display_name.
create function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  v_name := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80);
  if v_name = '' then
    v_name := nullif(left(btrim(split_part(coalesce(new.email, ''), '@', 1)), 80), '');
  end if;
  insert into public.profiles (id, display_name, platform_role)
  values (new.id, v_name, 'user')
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

alter table public.profiles enable row level security;

-- Table privileges: read own row; UPDATE only the display_name column. No INSERT/DELETE.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
