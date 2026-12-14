-- Member directory (migration 20261221000001): same-org names and roles only. Rolled back at the end.
begin;
\i _helpers.sql
\i _fixture_ops.sql

update public.profiles set display_name = 'Maya Torres' where id = t.u(1);
update public.profiles set display_name = 'Liam Chen' where id = t.u(4);
update public.profiles set display_name = 'Other Org Owner' where id = t.u(7);
update public.profiles set display_name = null where id = t.u(3);
update public.profiles set display_name = (select split_part(email, '@', 1) from auth.users where id = t.u(2)) where id = t.u(2);

select t.as_user(t.u(4));
select t.q_eq('housekeeping member sees all 6 members of its own org', 'select count(*) from public.list_organization_members(t.u(100))', '6');
select t.q_eq('names and roles are returned', 'select display_name || '':'' || role from public.list_organization_members(t.u(100)) where user_id = t.u(1)', 'Maya Torres:owner');
select t.q_eq('a member without a display name gets null, not an error', 'select count(*) from public.list_organization_members(t.u(100)) where user_id = t.u(3) and display_name is null', '1');
select t.q_eq('a display name equal to the email local part (sign-up fallback) is hidden', 'select count(*) from public.list_organization_members(t.u(100)) where user_id = t.u(2) and display_name is null', '1');
select t.ok('result columns are exactly user_id, display_name, role',
  (select array_agg(x order by o) = array['user_id','display_name','role'] from unnest((select proargnames from pg_proc where oid = 'public.list_organization_members(uuid)'::regprocedure)) with ordinality as n(x, o) where o > 1));
select t.q_eq('profiles stay own-row only', 'select count(*) from public.profiles', '1');
select t.throws('a member of org A cannot read org B', 'select * from public.list_organization_members(t.u(200))', '%not found%');
select t.throws('an unknown organization is refused the same way', 'select * from public.list_organization_members(t.u(999))', '%not found%');

select t.as_user(t.u(7));
select t.q_eq('org B owner sees only org B members', 'select count(*) from public.list_organization_members(t.u(200))', '1');
select t.throws('org B owner cannot read org A', 'select * from public.list_organization_members(t.u(100))', '%not found%');

select t.as_anon();
select t.throws('anon is refused', 'select * from public.list_organization_members(t.u(100))', '%permission denied%');
rollback;
