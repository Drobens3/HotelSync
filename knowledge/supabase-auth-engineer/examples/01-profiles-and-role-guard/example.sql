-- profiles linked to auth.users, default role 'user', and no self-promotion.
\set ON_ERROR_STOP off
\i ../../../_shared/supabase_auth_stub.sql
drop table if exists public.profiles cascade;
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  platform_role text not null default 'user' check (platform_role in ('user', 'super_admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy profiles_select_own on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy profiles_update_own on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
-- Column-level privileges: clients may change display_name only. platform_role is not updatable by clients.
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Trigger creates a profile for every new auth user. It IGNORES any role in user metadata.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name) values (new.id, new.raw_user_meta_data->>'display_name');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

\echo '--- Sign-up #1 (the first user) and #2, one tries to smuggle platform_role via metadata'
delete from auth.users where email in ('first@example.test', 'mallory@example.test');
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001', 'first@example.test', '{"display_name":"First User"}'),
 ('00000000-0000-0000-0000-000000000002', 'mallory@example.test', '{"display_name":"Mallory","platform_role":"super_admin"}');
\echo '--- Expect both rows with platform_role = user (first user is NOT auto-promoted; metadata ignored)'
select u.email, p.display_name, p.platform_role from public.profiles p join auth.users u on u.id = p.id order by u.email;

begin;
set local role authenticated;
select public.simulate_login('00000000-0000-0000-0000-000000000002');
\echo '--- Mallory updates own display name (expect UPDATE 1)'
update public.profiles set display_name = 'Mallory M.' where id = '00000000-0000-0000-0000-000000000002';
\echo '--- Mallory promotes herself (expect ERROR: permission denied for table profiles)'
update public.profiles set platform_role = 'super_admin' where id = '00000000-0000-0000-0000-000000000002';
rollback;
begin;
set local role authenticated;
select public.simulate_login('00000000-0000-0000-0000-000000000002');
\echo '--- Mallory reads other profiles (expect only her own row)'
select display_name, platform_role from public.profiles;
rollback;
