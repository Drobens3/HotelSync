-- ADR-014: housekeeping and viewer cannot read guest PII or the guest link; they keep rooms, stays and the dashboard.
-- Also: reservations cannot be inserted or updated by any client role (RPC path only).
begin;
\i _helpers.sql
\i _fixture_ops.sql

-- Privileged fixture: one guest, one checked-in reservation with a folio.
insert into public.guests (id, organization_id, property_id, first_name, last_name, email, phone, notes)
  values (t.u(130), t.u(100), t.u(101), 'Gina', 'Guest', 'gina@example.com', '+1-555-0100', 'Allergic to feathers');
insert into public.reservations (id, organization_id, property_id, confirmation_code, guest_id, room_type_id, room_id,
                                 check_in, check_out, status, total_minor, currency)
  values (t.u(131), t.u(100), t.u(101), 'PII-0001', t.u(130), t.u(110), t.u(120), t.d(-1), t.d(2), 'checked_in', 30000, 'USD');
insert into public.folios (id, organization_id, property_id, reservation_id, currency) values (t.u(132), t.u(100), t.u(101), t.u(131), 'USD');
insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description)
  values (t.u(100), t.u(101), t.u(132), 'charge', 'room', 30000, 'Room charge');

-- Roles with PII access read guests, reservations, folios.
select t.as_user(t.u(1));
select t.q_eq('owner reads guests', $$select count(*)::text from public.guests$$, '1');
select t.as_user(t.u(5));
select t.q_eq('manager reads guests', $$select count(*)::text from public.guests$$, '1');
select t.as_user(t.u(2));
select t.q_eq('front_desk reads guests', $$select count(*)::text from public.guests$$, '1');
select t.q_eq('front_desk reads reservations', $$select count(*)::text from public.reservations$$, '1');
select t.q_eq('front_desk reads guest email', $$select email from public.guests$$, 'gina@example.com');
select t.q_eq('front_desk reads folios', $$select count(*)::text from public.folios$$, '1');
select t.as_user(t.u(6));
select t.q_eq('accountant reads guests', $$select count(*)::text from public.guests$$, '1');
select t.q_eq('accountant reads folio entries', $$select count(*)::text from public.folio_entries$$, '1');

-- housekeeping and viewer: zero PII, zero guest link, zero financial rows.
select t.as_user(t.u(4));
select t.q_eq('housekeeping reads 0 guests', $$select count(*)::text from public.guests$$, '0');
select t.q_eq('housekeeping reads 0 guests by id', $$select count(*)::text from public.guests where id = t.u(130)$$, '0');
select t.q_eq('housekeeping reads 0 reservations (guest_id is PII)', $$select count(*)::text from public.reservations$$, '0');
select t.q_eq('housekeeping reads 0 folios', $$select count(*)::text from public.folios$$, '0');
select t.q_eq('housekeeping reads 0 folio entries', $$select count(*)::text from public.folio_entries$$, '0');
select t.q_eq('housekeeping reads 0 reservation history', $$select count(*)::text from public.reservation_history$$, '0');
select t.q_eq('housekeeping still reads rooms', $$select count(*)::text from public.rooms$$, '5');
select t.q_eq('housekeeping reads stays without guest identity (room_stays)', $$select count(*)::text from public.room_stays$$, '1');
select t.q_eq('room_stays shows the room and dates', $$select room_id::text || '/' || status from public.room_stays$$, t.u(120)::text || '/checked_in');
select t.q_eq('housekeeping gets the dashboard', $$select (public.get_dashboard(t.u(101)) -> 'in_house')::text$$, '1');
select t.throws('housekeeping cannot insert guests', $$insert into public.guests (organization_id, property_id, first_name, last_name) values (t.u(100), t.u(101), 'X', 'Y')$$, '%row-level security%');
select t.as_user(t.u(3));
select t.q_eq('viewer reads 0 guests', $$select count(*)::text from public.guests$$, '0');
select t.q_eq('viewer reads 0 reservations', $$select count(*)::text from public.reservations$$, '0');
select t.q_eq('viewer reads 0 folios', $$select count(*)::text from public.folios$$, '0');
select t.q_eq('viewer reads rooms', $$select count(*)::text from public.rooms$$, '5');
select t.q_eq('viewer reads room_stays', $$select count(*)::text from public.room_stays$$, '1');
select t.q_eq('viewer gets the dashboard', $$select (public.get_dashboard(t.u(101)) -> 'in_house')::text$$, '1');
select t.q_eq('viewer search_availability works', $$select count(*)::text from public.search_availability(t.u(101), t.d(10), t.d(12))$$, '2');
select t.as_admin();
select t.q_eq('room_stays exposes no guest, money or code columns',
  $$select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'room_stays'
      and (column_name like '%guest%' or column_name like '%total%' or column_name like '%code%' or column_name = 'source')$$, '0');
select t.q_eq('room_stays view is not security_invoker (RLS-restricted base table)',
  $$select (coalesce(reloptions::text, '') like '%security_invoker%')::text from pg_class where oid = 'public.room_stays'::regclass$$, 'false');

-- Other tenant sees nothing, anon has no access.
select t.as_user(t.u(7));
select t.q_eq('other tenant reads 0 room_stays', $$select count(*)::text from public.room_stays$$, '0');
select t.q_eq('other tenant reads 0 guests', $$select count(*)::text from public.guests$$, '0');
select t.as_anon();
select t.throws('anon cannot read room_stays', $$select * from public.room_stays$$, 'permission denied%');
select t.throws('anon cannot read guests', $$select * from public.guests$$, 'permission denied%');
select t.throws('anon cannot read folios', $$select * from public.folios$$, 'permission denied%');

-- No client role can insert or update reservations; the RPC is the only path.
select t.as_user(t.u(1));
select t.throws('owner cannot insert a reservation directly',
  $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'PII-0002', t.u(130), t.u(110), t.d(20), t.d(21), 1, 'USD')$$, 'permission denied%');
select t.throws('owner cannot update reservation status directly', $$update public.reservations set status = 'cancelled'$$, 'permission denied%');
select t.throws('owner cannot update room status directly', $$update public.rooms set status = 'clean'$$, 'permission denied%');
select t.as_user(t.u(2));
select t.throws('front_desk cannot insert a reservation directly',
  $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'PII-0003', t.u(130), t.u(110), t.d(20), t.d(21), 1, 'USD')$$, 'permission denied%');
select t.throws('front_desk cannot write folio entries directly',
  $$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description)
    values (t.u(100), t.u(101), t.u(132), 'charge', 'other', 1, 'x')$$, 'permission denied%');
select t.throws('front_desk cannot write housekeeping tasks directly',
  $$insert into public.housekeeping_tasks (organization_id, property_id, room_id, task_type) values (t.u(100), t.u(101), t.u(120), 'clean')$$, 'permission denied%');
rollback;
