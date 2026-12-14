-- Tenant isolation with Row Level Security using Supabase-style auth.uid().
\set ON_ERROR_STOP off
\i ../../../_shared/supabase_auth_stub.sql
drop schema if exists ex_rls cascade;
create schema ex_rls;
create schema if not exists private;
set search_path = ex_rls;

create table organizations (id uuid primary key, name text not null);
create table organization_members (
  organization_id uuid references organizations(id),
  user_id uuid references auth.users(id),
  role text not null default 'staff',
  primary key (organization_id, user_id)
);
create table guests (
  id serial primary key,
  organization_id uuid not null references organizations(id),
  full_name text not null
);
create index on guests (organization_id);

-- security definer helper (in a non-exposed schema) avoids recursive RLS on members
create or replace function private.is_org_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ex_rls.organization_members m
                 where m.organization_id = org and m.user_id = (select auth.uid()))
$$;
grant usage on schema private, ex_rls to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;

alter table guests enable row level security;
create policy guests_select on guests for select to authenticated using (private.is_org_member(organization_id));
create policy guests_insert on guests for insert to authenticated with check (private.is_org_member(organization_id));
grant select, insert on guests to authenticated;
grant usage on sequence guests_id_seq to authenticated;

-- fictional data: two hotel organizations, one user each
insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-0000000000a1', 'manager@grand.example'),
 ('00000000-0000-0000-0000-0000000000b1', 'manager@seaside.example')
 on conflict do nothing;
insert into organizations values
 ('00000000-0000-0000-0000-00000000000a', 'HotelSync Grand Hotel (fictional)'),
 ('00000000-0000-0000-0000-00000000000b', 'Seaside Boutique (fictional)');
insert into organization_members values
 ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1');
insert into guests (organization_id, full_name) values
 ('00000000-0000-0000-0000-00000000000a', 'Ada Example'),
 ('00000000-0000-0000-0000-00000000000b', 'Ben Sample');

begin;
set local role authenticated;
select public.simulate_login('00000000-0000-0000-0000-0000000000a1');
\echo '--- Grand manager sees only Grand guests (expect 1 row: Ada Example)'
select full_name from guests;
\echo '--- Grand manager reads Seaside guest by id (expect 0 rows)'
select full_name from guests where organization_id = '00000000-0000-0000-0000-00000000000b';
\echo '--- Grand manager inserts into Seaside (expect ERROR: new row violates row-level security policy)'
insert into guests (organization_id, full_name) values ('00000000-0000-0000-0000-00000000000b', 'Intruder');
rollback;

begin;
set local role authenticated;
\echo '--- No login at all (expect 0 rows)'
select count(*) as visible_without_login from guests;
rollback;
drop schema ex_rls cascade;
