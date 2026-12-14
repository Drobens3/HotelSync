-- supabase/manual/promote-super-admin.sql: promotes exactly one account; refuses unknown email / second super_admin.
-- The shipped file is loaded and its placeholder email substituted, so the real script text is what is tested.
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'Owner@example.test');
select t.mk_user(t.u(2), 'second@example.test');

\set script `cat ../manual/promote-super-admin.sql`
select replace(:'script', 'CHANGE-ME@example.com', 'ghost@example.test')  as s_ghost  \gset
select replace(:'script', 'CHANGE-ME@example.com', 'owner@EXAMPLE.test')  as s_owner  \gset
select replace(:'script', 'CHANGE-ME@example.com', 'second@example.test') as s_second \gset

select t.q_eq('nobody is super_admin initially (no auto-promotion of the first user)',
  $$select count(*)::text from public.profiles where platform_role = 'super_admin'$$, '0');
select t.throws('placeholder email as shipped fails', :'script', '%no auth user with email%');
select t.throws('unknown email fails', :'s_ghost', '%no auth user with email%');
select t.q_eq('nothing promoted after failures', $$select count(*)::text from public.profiles where platform_role = 'super_admin'$$, '0');

select t.run(:'s_owner');  -- promotion of an existing user (case-insensitive email match) must not raise
select t.q_eq('exactly one super_admin', $$select count(*)::text from public.profiles where platform_role = 'super_admin'$$, '1');
select t.q_eq('the right account was promoted', $$select id = t.u(1) from public.profiles where platform_role = 'super_admin'$$, 'true');
select t.q_eq('other account untouched', $$select platform_role from public.profiles where id = t.u(2)$$, 'user');
select t.q_eq('audit row written without organization',
  $$select count(*)::text from public.audit_logs where action = 'platform.super_admin_promoted' and organization_id is null and entity_id = t.u(1)$$, '1');

select t.throws('second super_admin refused', :'s_second', '%different super_admin already exists%');
select t.q_eq('still exactly one super_admin', $$select count(*)::text from public.profiles where platform_role = 'super_admin'$$, '1');
-- Scoped to the account created in this test, so audit rows left in the database by other suites cannot interfere.
select count(*) as audit_before from public.audit_logs where action = 'platform.super_admin_promoted' \gset
select t.run(:'s_owner');  -- re-running for the same account is a no-op (must not raise)
select t.q_eq('no duplicate audit row on re-run (global count unchanged)',
  format($$select (count(*) - %s)::text from public.audit_logs where action = 'platform.super_admin_promoted'$$, :'audit_before'), '0');
select t.q_eq('exactly one audit row for this account',
  $$select count(*)::text from public.audit_logs where action = 'platform.super_admin_promoted' and entity_id = t.u(1)$$, '1');

-- A signed-in user still cannot do it themselves, even for their own row.
select t.as_user(t.u(2));
select t.throws('user cannot self-promote after the owner was promoted',
  $$update public.profiles set platform_role = 'super_admin' where id = t.u(2)$$, 'permission denied%');
select t.as_admin();
rollback;
