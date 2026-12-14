-- Identity: profile trigger, role guard, anon lockout, RLS enabled everywhere.
begin;
\i _helpers.sql

select t.mk_user(t.u(1), 'evil@example.test',
  jsonb_build_object('platform_role','super_admin','role','super_admin','is_super_admin',true,
                     'display_name', '   ' || repeat('x', 120) || '   '),
  jsonb_build_object('platform_role','super_admin','role','super_admin'));
select t.mk_user(t.u(2), 'plain@example.test');

select t.q_eq('trigger ignores metadata role (user_metadata + app_metadata)',
  $$select platform_role from public.profiles where id = t.u(1)$$, 'user');
select t.q_eq('display_name trimmed and capped at 80 chars',
  $$select char_length(display_name)::text from public.profiles where id = t.u(1)$$, '80');
select t.q_eq('display_name falls back to email local part',
  $$select display_name from public.profiles where id = t.u(2)$$, 'plain');
select t.q_eq('every new user gets exactly one profile',
  $$select count(*)::text from public.profiles where id in (t.u(1), t.u(2))$$, '2');

-- Self-promotion is impossible for a signed-in user.
select t.as_user(t.u(2));
select t.throws('cannot update own platform_role',
  $$update public.profiles set platform_role = 'super_admin' where id = t.u(2)$$, 'permission denied%');
select t.throws('cannot update profile id',
  $$update public.profiles set id = t.u(99) where id = t.u(2)$$, 'permission denied%');
select t.throws('cannot insert a profile',
  $$insert into public.profiles (id, platform_role) values (t.u(98), 'super_admin')$$, 'permission denied%');
select t.throws('cannot delete a profile',
  $$delete from public.profiles where id = t.u(2)$$, 'permission denied%');
update public.profiles set display_name = 'Renamed' where id = t.u(2);
select t.q_eq('can update own display_name', $$select display_name from public.profiles where id = t.u(2)$$, 'Renamed');
select t.q_eq('sees only own profile', $$select count(*)::text from public.profiles$$, '1');
update public.profiles set display_name = 'Hacked' where id = t.u(1);
select t.as_admin();
select t.q_eq('cannot update another user''s profile',
  $$select display_name is distinct from 'Hacked' from public.profiles where id = t.u(1)$$, 'true');
select t.q_eq('platform_role still user', $$select platform_role from public.profiles where id = t.u(2)$$, 'user');

-- anon has no access to anything.
select t.as_anon();
select t.throws('anon cannot read ' || tbl, format('select * from public.%I', tbl), 'permission denied%')
from unnest(array['profiles','organizations','organization_members','properties','room_types','rooms',
                  'guests','reservations','audit_logs']) as tbl;
select t.throws('anon cannot insert guests',
  $$insert into public.guests (organization_id, property_id, first_name, last_name) values (t.u(1), t.u(1), 'a', 'b')$$,
  'permission denied%');
select t.throws('anon cannot call create_organization',
  $$select public.create_organization('Org x', 'Prop x', 'UTC', 'USD', false)$$, 'permission denied%');
select t.throws('anon cannot call get_dashboard', $$select public.get_dashboard(t.u(1), null)$$, 'permission denied%');
select t.throws('anon cannot call private.is_org_member', $$select private.is_org_member(t.u(1))$$, 'permission denied%');
select t.as_admin();

-- Structure guarantees.
select t.q_eq('RLS enabled on every public table',
  $$select count(*)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$$, '0');
select t.q_eq('no DELETE policy anywhere in public',
  $$select count(*)::text from pg_policies where schemaname = 'public' and cmd in ('DELETE','ALL')$$, '0');
select t.q_eq('no policy targets anon or public',
  $$select count(*)::text from pg_policies where schemaname = 'public' and not (roles = '{authenticated}')$$, '0');
select t.q_eq('authenticated holds no DELETE/TRUNCATE privilege on public tables',
  $$select count(*)::text from information_schema.role_table_grants
    where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('DELETE','TRUNCATE')$$, '0');
select t.q_eq('anon holds no privilege on public tables',
  $$select count(*)::text from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'$$, '0');
select t.q_eq('anon/public cannot execute public or private functions',
  $$select count(*)::text from information_schema.routine_privileges
    where routine_schema in ('public','private') and grantee in ('anon','PUBLIC')$$, '0');
select t.q_eq('definer functions in public/private use search_path = ''''',
  $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public','private') and p.prosecdef
      and not coalesce(p.proconfig @> array['search_path=""'], false)$$, '0');
rollback;
