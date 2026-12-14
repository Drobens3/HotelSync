-- Migration 6 (security review fixes): reservation money columns, currency, member audit, property insert columns, messages.
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'owner7@example.test');
select t.mk_user(t.u(2), 'fd7@example.test');
select t.mk_user(t.u(3), 'mgr7@example.test');
select t.mk_org(t.u(100), t.u(101), t.u(1));
insert into public.organization_members (organization_id, user_id, role) values
  (t.u(100), t.u(2), 'front_desk'), (t.u(100), t.u(3), 'manager');
insert into public.room_types (id, organization_id, property_id, code, name, base_rate_minor, max_occupancy)
  values (t.u(110), t.u(100), t.u(101), 'STD', 'Standard', 10000, 2);
insert into public.guests (id, organization_id, property_id, first_name, last_name) values (t.u(120), t.u(100), t.u(101), 'Ann', 'Guest');
insert into public.reservations (id, organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
  values (t.u(130), t.u(100), t.u(101), 'FX-0001', t.u(120), t.u(110), '2027-06-01', '2027-06-03', 20000, 'USD');

-- ---- 1. money columns on reservations
select t.as_user(t.u(2));
select t.throws('front_desk cannot update total_minor', $$update public.reservations set total_minor = 0 where id = t.u(130)$$, 'permission denied%');
select t.throws('front_desk cannot update currency', $$update public.reservations set currency = 'JPY' where id = t.u(130)$$, 'permission denied%');
select t.throws('front_desk cannot update any reservation column (workflow RPCs only)', $$update public.reservations set adults = 2 where id = t.u(130)$$, 'permission denied%');
select t.throws('front_desk cannot insert reservations directly (create_reservation computes the price)',
  $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'FX-0004', t.u(120), t.u(110), '2027-07-01', '2027-07-02', 100, 'USD')$$, 'permission denied%');
-- The currency trigger remains as defense in depth for any privileged write path.
select t.as_admin();
select t.throws('currency XXX rejected on insert',
  $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'FX-0002', t.u(120), t.u(110), '2027-07-01', '2027-07-02', 100, 'XXX')$$,
  'reservation currency must equal the property currency');
select t.throws('currency EUR rejected on insert (property is USD)',
  $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'FX-0003', t.u(120), t.u(110), '2027-07-01', '2027-07-02', 100, 'EUR')$$,
  'reservation currency must equal the property currency');
select t.throws('trigger also guards owner-level updates of currency',
  $$update public.reservations set currency = 'EUR' where id = t.u(130)$$, 'reservation currency must equal the property currency');
select t.run($$update public.reservations set total_minor = 25000 where id = t.u(130)$$);
select t.q_eq('definer/owner path can still change total_minor', $$select total_minor::text from public.reservations where id = t.u(130)$$, '25000');

-- ---- 2. membership audit
select t.q_eq('owner bootstrap + two inserts audited as member.added',
  $$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'member.added'$$, '3');
select t.as_user(t.u(1));
select t.run($$update public.organization_members set role = 'viewer' where organization_id = t.u(100) and user_id = t.u(2)$$);
select t.as_admin();
select t.q_eq('role change audited with actor and old/new role',
  $$select actor_id = t.u(1) and details->>'old_role' = 'front_desk' and details->>'new_role' = 'viewer' and details->>'user_id' = t.u(2)::text
    from public.audit_logs where organization_id = t.u(100) and action = 'member.role_changed'$$, 'true');
select t.mk_user(t.u(4), 'new7@example.test');
select t.as_user(t.u(3));  -- manager adds a viewer
select t.run($$insert into public.organization_members (organization_id, user_id, role) values (t.u(100), t.u(4), 'viewer')$$);
select t.as_admin();
select t.q_eq('insert by manager audited with manager as actor',
  $$select count(*)::text from public.audit_logs where action = 'member.added' and actor_id = t.u(3) and details->>'new_role' = 'viewer'$$, '1');
update public.organization_members set role = 'viewer' where user_id = t.u(4);
select t.q_eq('no-op role update writes no audit row',
  $$select count(*)::text from public.audit_logs where action = 'member.role_changed'$$, '1');
delete from public.organization_members where user_id = t.u(4);
select t.q_eq('removal audited', $$select count(*)::text from public.audit_logs where action = 'member.removed' and details->>'user_id' = t.u(4)::text$$, '1');

-- ---- 3. properties INSERT columns
select t.as_user(t.u(1));
select t.throws('client cannot set total_rooms on insert',
  $$insert into public.properties (organization_id, name, timezone, currency, total_rooms) values (t.u(100), 'Evil', 'UTC', 'USD', 99999)$$, 'permission denied%');
select t.throws('client cannot set is_demo on insert',
  $$insert into public.properties (organization_id, name, timezone, currency, is_demo) values (t.u(100), 'Evil', 'UTC', 'USD', true)$$, 'permission denied%');
select t.run($$insert into public.properties (organization_id, name, timezone, currency) values (t.u(100), 'Honest Annex', 'UTC', 'USD')$$);
select t.q_eq('plain client insert gets total_rooms 0 and is_demo false',
  $$select total_rooms || ' ' || is_demo from public.properties where name = 'Honest Annex'$$, '0 false');
select t.as_admin();

-- create_organization / demo seeding still set is_demo and total_rooms (definer path)
select t.mk_user(t.u(9), 'creator7@example.test');
select t.as_user(t.u(9));
select public.create_organization('Demo Seven', 'Grand Seven', 'UTC', 'USD', true) as o_demo \gset
select t.q_eq('demo seeding still works: is_demo true, 150 rooms',
  format($$select is_demo || ' ' || total_rooms from public.properties where organization_id = %L$$, :'o_demo'), 'true 150');
select t.q_eq('demo reservations all carry the property currency',
  format($$select count(*)::text from public.reservations where organization_id = %L and currency <> 'USD'$$, :'o_demo'), '0');
select public.create_organization('Plain Seven', 'Plain Prop', 'Europe/Paris', 'EUR', false) as o_plain \gset
select t.q_eq('plain create_organization: is_demo false, 0 rooms',
  format($$select is_demo || ' ' || total_rooms from public.properties where organization_id = %L$$, :'o_plain'), 'false 0');

-- ---- 4. messages do not reflect input
select t.throws('RPC timezone message is fixed',
  $$select public.create_organization('Org Seven', 'Prop', 'Evil<script>/Zone', 'USD', false)$$, 'invalid timezone');
select t.as_admin();
select t.as_user(t.u(1));
select t.throws('trigger timezone message is fixed',
  $$insert into public.properties (organization_id, name, timezone, currency) values (t.u(100), 'Bad', 'Evil<script>/Zone', 'USD')$$, 'invalid timezone');
select t.as_admin();
select t.throws('illegal transition message is fixed',
  $$update public.reservations set status = 'checked_out' where id = t.u(130)$$, 'illegal reservation status transition');
select t.as_admin();
rollback;
