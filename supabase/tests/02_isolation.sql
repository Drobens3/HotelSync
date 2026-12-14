-- Tenant isolation between organization A (demo data) and B, plus intra-org role checks.
begin;
\i _helpers.sql

select t.mk_user(t.u(1), 'a-owner@example.test');
select t.mk_user(t.u(2), 'b-owner@example.test');
select t.mk_user(t.u(3), 'a-viewer@example.test');
select t.mk_user(t.u(4), 'a-manager@example.test');

-- A creates a demo org; B creates an empty org.
select t.as_user(t.u(1));
select public.create_organization('Alpha Hotels', 'Alpha Grand', 'UTC', 'EUR', true) as org_a \gset
select t.as_user(t.u(2));
select public.create_organization('Bravo Hotels', 'Bravo Inn', 'Europe/Paris', 'EUR', false) as org_b \gset
select t.as_admin();
select id as prop_a from public.properties where organization_id = :'org_a' \gset
select id as prop_b from public.properties where organization_id = :'org_b' \gset
insert into public.organization_members values (:'org_a', t.u(3), 'viewer'), (:'org_a', t.u(4), 'manager');

-- Demo seeding result for A.
select t.as_user(t.u(1));
select t.q_eq('A sees its org', $$select count(*)::text from public.organizations$$, '1');
select t.q_eq('demo: 150 rooms', $$select count(*)::text from public.rooms$$, '150');
select t.q_eq('demo: floors 1-10', $$select min(floor) || '-' || max(floor) from public.rooms$$, '1-10');
select t.q_eq('demo: 5 room types', $$select count(*)::text from public.room_types$$, '5');
select t.q_eq('demo: 40 fictional guests on example.com',
  $$select count(*) filter (where email like '%@example.com')::text || '/' || count(*) from public.guests$$, '40/40');
select t.q_eq('demo: property total_rooms = 150', $$select total_rooms::text from public.properties$$, '150');
select t.q_eq('demo: location overrides given tz/currency (documented)',
  $$select timezone || ' ' || currency || ' ' || latitude || ' ' || longitude from public.properties$$,
  'America/New_York USD 25.790700 -80.130000');
select t.q_eq('demo: given property name kept', $$select name from public.properties$$, 'Alpha Grand');
select t.q_eq('demo: has in-house, arrival, departure, future, cancelled data',
  $$select count(distinct status)::text from public.reservations$$, '6');
select t.ok('demo: occupied rooms == checked_in reservations not yet past check-out (96)',
  (select count(*) from public.rooms where status = 'occupied') = 96
  and (select count(*) from public.reservations r where r.status = 'checked_in'
         and r.check_out >= (now() at time zone 'America/New_York')::date) = 96);
select t.ok('demo: every checked_in reservation has a room that is occupied',
  not exists (select 1 from public.reservations r join public.rooms m on m.id = r.room_id
              where r.status = 'checked_in' and m.status <> 'occupied'));
select t.q_eq('creator is owner member',
  $$select role from public.organization_members where user_id = t.u(1)$$, 'owner');
select t.q_eq('audit rows written for create + seed',
  $$select string_agg(distinct action, ',' order by action) from public.audit_logs$$, 'demo_data.seeded,member.added,organization.created');

-- B sees nothing of A.
select t.as_user(t.u(2));
select t.q_eq('B sees only its org', $$select name from public.organizations$$, 'Bravo Hotels');
select t.q_eq('B sees 0 of A org by id',  format($$select count(*)::text from public.organizations where id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 members of A',    format($$select count(*)::text from public.organization_members where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 properties of A', format($$select count(*)::text from public.properties where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 room_types of A', format($$select count(*)::text from public.room_types where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 rooms of A',      format($$select count(*)::text from public.rooms where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 guests of A',     format($$select count(*)::text from public.guests where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 reservations of A', format($$select count(*)::text from public.reservations where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B sees 0 audit logs of A', format($$select count(*)::text from public.audit_logs where organization_id = %L$$, :'org_a'), '0');
select t.q_eq('B total visible rooms/guests/reservations is 0',
  $$select (select count(*) from public.rooms) + (select count(*) from public.guests) + (select count(*) from public.reservations) $$, '0');
select t.throws('B cannot insert guest into A with forged organization_id',
  format($$insert into public.guests (organization_id, property_id, first_name, last_name) values (%L, %L, 'Mallory', 'X')$$, :'org_a', :'prop_a'),
  '%row-level security%');
select t.throws('B cannot attach guest to A property using B organization_id (composite FK)',
  format($$insert into public.guests (organization_id, property_id, first_name, last_name) values (%L, %L, 'Mallory', 'X')$$, :'org_b', :'prop_a'),
  '%foreign key%');
select t.throws('B cannot add itself as member of A',
  format($$insert into public.organization_members values (%L, t.u(2), 'owner')$$, :'org_a'), '%row-level security%');
select t.throws('B cannot create a property inside A',
  format($$insert into public.properties (organization_id, name, timezone, currency) values (%L, 'Evil', 'UTC', 'USD')$$, :'org_a'), '%row-level security%');
select t.as_admin();
select count(*) as clean_before from public.rooms where organization_id = :'org_a' and status = 'clean' \gset
select t.as_user(t.u(2));
select t.throws('B cannot update rooms at all (no client UPDATE; status changes use update_room_status)',
  format($$update public.rooms set status = 'clean' where organization_id = %L$$, :'org_a'), 'permission denied%');
update public.organizations set name = 'Pwned' where id = :'org_a';
select t.throws('B get_dashboard on A property', format($$select public.get_dashboard(%L, null)$$, :'prop_a'), 'property not found');
select t.as_admin();
select t.q_eq('B updates on A affected 0 rows (rooms)',
  format($$select count(*)::text from public.rooms where organization_id = %L and status = 'clean'$$, :'org_a'), :'clean_before');
select t.q_eq('B update of A organization name affected 0 rows',
  format($$select name from public.organizations where id = %L$$, :'org_a'), 'Alpha Hotels');

-- Reverse direction: A cannot see B.
select t.as_user(t.u(1));
select t.q_eq('A sees 0 of B properties', format($$select count(*)::text from public.properties where organization_id = %L$$, :'org_b'), '0');

-- Intra-org roles: viewer reads but cannot write; manager cannot mint owners.
select id as rid, status as rstat from public.rooms where organization_id = :'org_a' order by number limit 1 \gset
select t.as_user(t.u(3));
select t.q_eq('viewer can read rooms', $$select count(*)::text from public.rooms$$, '150');
select t.throws('viewer cannot insert guest',
  format($$insert into public.guests (organization_id, property_id, first_name, last_name) values (%L, %L, 'V', 'V')$$, :'org_a', :'prop_a'),
  '%row-level security%');
select t.throws('viewer cannot update rooms', format($$update public.rooms set status = 'out_of_order' where id = %L$$, :'rid'), 'permission denied%');
update public.organization_members set role = 'owner' where user_id = t.u(3);
select t.as_admin();
select t.q_eq('viewer room update ignored (0 rows)', format($$select status from public.rooms where id = %L$$, :'rid'), :'rstat');
select t.q_eq('viewer cannot self-promote to owner', $$select role from public.organization_members where user_id = t.u(3)$$, 'viewer');
select t.as_user(t.u(4));
select t.throws('manager cannot add an owner',
  format($$insert into public.organization_members values (%L, t.u(2), 'owner')$$, :'org_a'), '%row-level security%');
select t.throws('manager cannot promote self to owner (WITH CHECK)', $$update public.organization_members set role = 'owner' where user_id = t.u(4)$$, '%row-level security%');
select t.as_admin();
select t.q_eq('manager cannot promote self to owner', $$select role from public.organization_members where user_id = t.u(4)$$, 'manager');
select t.as_user(t.u(1));
select t.throws('last owner cannot be demoted',
  $$update public.organization_members set role = 'viewer' where user_id = t.u(1)$$, '%at least one owner%');
select t.throws('members cannot be deleted by clients', $$delete from public.organization_members where user_id = t.u(3)$$, 'permission denied%');
select t.throws('organization_id of a guest cannot be reassigned',
  $$update public.guests set organization_id = t.u(777)$$, 'permission denied%');
select t.throws('audit_logs cannot be written by clients',
  $$insert into public.audit_logs (action, entity) values ('x','y')$$, 'permission denied%');
select t.as_admin();
select t.throws('audit_logs is append-only even for admin', $$update public.audit_logs set action = 'x'$$, '%append-only%');
rollback;
