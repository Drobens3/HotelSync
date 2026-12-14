-- Reservation RPCs: pricing, availability, validation, workflow, role denials, cross-tenant denial.
begin;
\i _helpers.sql
\i _fixture_ops.sql

-- ===================================================== pricing (hand computed)
select t.as_user(t.u(2));
select t.mkres(30, 33) as r1 \gset
select t.q_eq('3 nights x 10000 = 30000', format($$select total_minor::text from public.reservations where id = %L$$, :'r1'), '30000');
select t.mkres(30, 34, t.u(111), null, 2, 1) as r2 \gset
select t.q_eq('4 nights x 15000 = 60000 (DLX)', format($$select total_minor::text from public.reservations where id = %L$$, :'r2'), '60000');
select t.q_eq('new reservation is confirmed, USD, direct, no room',
  format($$select status || '/' || currency || '/' || source || '/' || coalesce(room_id::text, 'none') from public.reservations where id = %L$$, :'r1'), 'confirmed/USD/direct/none');
select t.ok('confirmation code format', (select confirmation_code ~ '^HS-[0-9A-F]{8}$' from public.reservations where id = t.u(0) or id = :'r1'));
select t.q_eq('guest created from jsonb', format($$select g.first_name || ' ' || g.last_name || ' ' || g.email from public.reservations r join public.guests g on g.id = r.guest_id where r.id = %L$$, :'r1'), 'Test Guest30-33 g3033@example.com');
select t.q_eq('history row written', format($$select action || ':' || to_status from public.reservation_history where reservation_id = %L$$, :'r1'), 'created:confirmed');
select t.q_eq('audit row written', format($$select count(*)::text from public.audit_logs where action = 'reservation.created' and entity_id = %L$$, :'r1'), '1');
select t.q_eq('audit details carry no guest identity',
  format($$select (details::text ~* 'guest|email|@')::text from public.audit_logs where action = 'reservation.created' and entity_id = %L$$, :'r1'), 'false');
select t.q_eq('search_availability totals (STD)', $$select total_minor::text || '/' || nightly_rate_minor::text from public.search_availability(t.u(101), t.d(30), t.d(33)) where code = 'STD'$$, '30000/10000');
select t.q_eq('search_availability totals (DLX 2 nights)', $$select total_minor::text from public.search_availability(t.u(101), t.d(30), t.d(32)) where code = 'DLX'$$, '30000');

-- existing guest id path
select t.q_eq('create with p_guest_id',
  format($$select (public.create_reservation(t.u(101), t.u(110), t.d(60), t.d(61), 1, 0, null, %L, null, 'phone') is not null)::text from public.reservations where id = %L$$,
         (select guest_id from public.reservations where id = :'r1'), :'r1'), 'true');
select t.q_eq('source stored', $$select source from public.reservations where check_in = t.d(60)$$, 'phone');

-- ===================================================== validation
select t.throws('check-out must be after check-in', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(10), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'check-out must be after check-in');
select t.throws('check-in in the past', $$select public.create_reservation(t.u(101), t.u(110), t.d(-1), t.d(1), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'check-in date is in the past');
select t.throws('61 nights rejected', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(71), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'stays are limited to 60 nights');
select t.throws('far future rejected', $$select public.create_reservation(t.u(101), t.u(110), t.d(800), t.d(801), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'check-in date is too far in the future');
select t.throws('0 adults rejected', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 0, 0, '{"first_name":"A","last_name":"B"}')$$, 'invalid number of guests');
select t.throws('capacity exceeded (max 2)', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 2, 1, '{"first_name":"A","last_name":"B"}')$$, 'party exceeds room type capacity');
select t.throws('bad source', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B"}', null, null, 'evil')$$, 'invalid reservation source');
select t.throws('neither guest nor guest id', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0)$$, 'provide either guest details or a guest id');
select t.throws('both guest and guest id', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B"}', t.u(999))$$, 'provide either guest details or a guest id');
select t.throws('missing last name', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, '{"first_name":"A"}')$$, 'guest first and last name are required%');
select t.throws('bad email', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B","email":"nope"}')$$, 'invalid guest email');
select t.throws('unknown guest id', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, null, t.u(999))$$, 'guest not found');
select t.throws('unknown room type', $$select public.create_reservation(t.u(101), t.u(999), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'room type not found');
select t.throws('room type of another tenant', $$select public.create_reservation(t.u(101), t.u(210), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'room type not found');
select t.throws('room of the wrong type', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B"}', null, t.u(123))$$, 'room does not belong to the selected room type');
select t.throws('out of order room', $$select public.create_reservation(t.u(101), t.u(110), t.d(10), t.d(11), 1, 0, '{"first_name":"A","last_name":"B"}', null, t.u(124))$$, 'room is out of service');
select t.q_eq('failed validations created no guests', $$select count(*)::text from public.guests where first_name = 'A'$$, '0');

-- ===================================================== availability (STD has 3 sellable rooms; room 104 is out of order)
select t.q_eq('STD available over untouched dates = 3', $$select available::text from public.search_availability(t.u(101), t.d(40), t.d(43)) where code = 'STD'$$, '3');
select t.q_eq('DLX available = 1', $$select available::text from public.search_availability(t.u(101), t.d(40), t.d(43)) where code = 'DLX'$$, '1');
select t.mkres(40, 43) as a1 \gset
select t.mkres(40, 43) as a2 \gset
select t.mkres(41, 44) as a3 \gset
select t.q_eq('STD available after 3 overlapping bookings (min over nights) = 0', $$select available::text from public.search_availability(t.u(101), t.d(40), t.d(43)) where code = 'STD'$$, '0');
select t.throws('4th overlapping STD booking refused', $$select t.mkres(41, 42)$$, 'no availability for the selected room type and dates');
select t.q_eq('back-to-back window after check-out day is free', $$select available::text from public.search_availability(t.u(101), t.d(44), t.d(46)) where code = 'STD'$$, '3');
select t.q_eq('one free night at the edge: window d39-d40 free', $$select available::text from public.search_availability(t.u(101), t.d(39), t.d(40)) where code = 'STD'$$, '3');
select t.q_eq('DLX unaffected by STD bookings', $$select available::text from public.search_availability(t.u(101), t.d(40), t.d(43)) where code = 'DLX'$$, '1');
select t.mkres(40, 43, t.u(111)) as a4 \gset
select t.throws('second DLX refused (1 room)', $$select t.mkres(41, 42, t.u(111))$$, 'no availability for the selected room type and dates');

-- cancel frees inventory
select public.cancel_reservation(:'a2', 'Guest changed plans');
select t.q_eq('cancelled', format($$select status from public.reservations where id = %L$$, :'a2'), 'cancelled');
select t.q_eq('cancel history carries reason', format($$select details ->> 'reason' from public.reservation_history where reservation_id = %L and action = 'cancelled'$$, :'a2'), 'Guest changed plans');
select t.q_eq('cancel audited', format($$select count(*)::text from public.audit_logs where action = 'reservation.cancelled' and entity_id = %L$$, :'a2'), '1');
select t.q_eq('availability restored by cancellation', $$select available::text from public.search_availability(t.u(101), t.d(41), t.d(43)) where code = 'STD'$$, '1');
select t.throws('cancel twice refused', format($$select public.cancel_reservation(%L, 'again please')$$, :'a2'), 'reservation cannot be cancelled in its current status');
select t.throws('cancel needs a reason', format($$select public.cancel_reservation(%L, 'x')$$, :'a1'), 'a reason of 3-200 characters is required');
select t.throws('cancel reason rejects card numbers', format($$select public.cancel_reservation(%L, 'card 4111 1111 1111 1111')$$, :'a1'), 'text fields must not contain card numbers');

-- ===================================================== assigned room + exclusion constraint
select t.mkres(50, 52, t.u(110), t.u(120)) as s1 \gset
select t.q_eq('room assigned at creation', format($$select room_id::text from public.reservations where id = %L$$, :'s1'), t.u(120)::text);
select t.throws('same room overlapping dates refused', $$select t.mkres(51, 53, t.u(110), t.u(120))$$, 'room is not available for the selected dates');
select t.ok('same room back-to-back allowed', t.mkres(52, 54, t.u(110), t.u(120)) is not null);
select t.mkres(50, 52) as s2 \gset
select public.assign_room(:'s2', t.u(121));
select t.q_eq('assign_room sets room', format($$select room_id::text from public.reservations where id = %L$$, :'s2'), t.u(121)::text);
select t.q_eq('assign_room history', format($$select count(*)::text from public.reservation_history where reservation_id = %L and action = 'room_assigned'$$, :'s2'), '1');
select t.mkres(50, 52) as s3 \gset
select t.throws('assign_room conflict', format($$select public.assign_room(%L, %L)$$, :'s3', t.u(121)), 'room is not available for the selected dates');
select t.throws('assign_room wrong type', format($$select public.assign_room(%L, %L)$$, :'s3', t.u(123)), 'room does not belong to the reserved room type');
select t.throws('assign_room out of order', format($$select public.assign_room(%L, %L)$$, :'s3', t.u(124)), 'room is out of service');
select t.throws('assign_room unknown room', format($$select public.assign_room(%L, %L)$$, :'s3', t.u(998)), 'room not found');
select t.throws('assign_room room of another tenant', format($$select public.assign_room(%L, %L)$$, :'s3', t.u(220)), 'room not found');

-- ===================================================== no_show
select t.mkres(0, 2) as n1 \gset
select t.mkres(7, 8) as n2 \gset
select t.throws('no_show before arrival refused', format($$select public.mark_no_show(%L)$$, :'n2'), 'arrival date has not been reached');
select public.mark_no_show(:'n1');
select t.q_eq('no_show status', format($$select status from public.reservations where id = %L$$, :'n1'), 'no_show');
select t.q_eq('no_show history + audit', format($$select (select count(*) from public.reservation_history where reservation_id = %1$L and action = 'no_show')::text || (select count(*) from public.audit_logs where entity_id = %1$L and action = 'reservation.no_show')::text$$, :'n1'), '11');
select t.throws('no_show twice refused', format($$select public.mark_no_show(%L)$$, :'n1'), 'reservation cannot be marked as no-show in its current status');

-- ===================================================== check-in
select t.mkres(0, 2) as c1 \gset
select t.throws('check-in without room', format($$select public.check_in(%L)$$, :'c1'), 'a room must be assigned before check-in');
select t.throws('check-in with wrong-type room', format($$select public.check_in(%L, %L)$$, :'c1', t.u(123)), 'room does not belong to the reserved room type');
select t.throws('check-in out-of-order room', format($$select public.check_in(%L, %L)$$, :'c1', t.u(124)), 'room is out of service');
select t.throws('check-in room of another tenant', format($$select public.check_in(%L, %L)$$, :'c1', t.u(220)), 'room not found');
select t.as_admin();
update public.rooms set status = 'dirty' where id = t.u(122);
select t.as_user(t.u(2));
select t.throws('check-in dirty room refused', format($$select public.check_in(%L, %L)$$, :'c1', t.u(122)), 'room is not clean');
select t.throws('front_desk cannot override', format($$select public.check_in(%L, %L, true)$$, :'c1', t.u(122)), 'insufficient privileges');
select public.check_in(:'c1', t.u(121)) as f1 \gset
select t.q_eq('check-in: reservation checked_in in room 121', format($$select status || '/' || room_id::text from public.reservations where id = %L$$, :'c1'), 'checked_in/' || t.u(121)::text);
select t.q_eq('check-in: room occupied', $$select status from public.rooms where id = t.u(121)$$, 'occupied') ;
select t.q_eq('check-in: folio open for the reservation', format($$select status || '/' || currency from public.folios where id = %L and reservation_id = %L$$, :'f1', :'c1'), 'open/USD');
select t.q_eq('check-in: one room charge per night (2)', format($$select count(*)::text from public.folio_entries where folio_id = %L and category = 'room'$$, :'f1'), '2');
select t.q_eq('check-in: balance = 2 x 10000', format($$select balance_minor::text from public.folio_summary where folio_id = %L$$, :'f1'), '20000');
select t.q_eq('check-in: charge descriptions are dated', format($$select string_agg(description, ',' order by description) from public.folio_entries where folio_id = %L$$, :'f1'),
  'Room charge ' || t.d(0)::text || ',Room charge ' || t.d(1)::text);
select t.q_eq('check-in history + audit', format($$select (select count(*) from public.reservation_history where reservation_id = %1$L and action = 'checked_in')::text || (select count(*) from public.audit_logs where entity_id = %1$L and action = 'reservation.checked_in')::text$$, :'c1'), '11');
select t.throws('check-in again refused', format($$select public.check_in(%L, %L)$$, :'c1', t.u(120)), 'only confirmed reservations can be checked in');
select t.mkres(0, 1) as c2 \gset
select t.throws('check-in occupied room refused', format($$select public.check_in(%L, %L)$$, :'c2', t.u(121)), 'room is occupied');
select t.mkres(5, 6) as c3 \gset
select t.throws('check-in before arrival date refused', format($$select public.check_in(%L, %L)$$, :'c3', t.u(120)), 'check-in is only allowed on the arrival date');
select t.as_user(t.u(5));
select public.check_in(:'c3', t.u(122), true) as f3 \gset
select t.q_eq('manager override: early arrival into a dirty room', format($$select status from public.reservations where id = %L$$, :'c3'), 'checked_in');
select t.q_eq('override recorded in the audit log', format($$select (details ->> 'override') from public.audit_logs where entity_id = %L and action = 'reservation.checked_in'$$, :'c3'), 'true');
select t.as_user(t.u(2));
select public.cancel_reservation(:'c2', 'No longer needed');
select t.throws('check-in of a cancelled reservation refused', format($$select public.check_in(%L, %L)$$, :'c2', t.u(120)), 'only confirmed reservations can be checked in');

-- cents are never lost: total 10001 over 3 nights -> 3334 + 3334 + 3333
select t.as_admin();
insert into public.reservations (id, organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
  values (t.u(190), t.u(100), t.u(101), 'ODD-0001', (select guest_id from public.reservations where id = :'c1'), t.u(110), t.d(0), t.d(3), 10001, 'USD');
select t.as_user(t.u(1));
select public.check_in(t.u(190), t.u(120)) as f4 \gset
select t.q_eq('remainder spread over first nights', format($$select string_agg(amount_minor::text, ',' order by description) from public.folio_entries where folio_id = %L$$, :'f4'), '3334,3334,3333');
select t.q_eq('sum of room charges = total_minor', format($$select sum(amount_minor)::text from public.folio_entries where folio_id = %L$$, :'f4'), '10001');

-- ===================================================== check-out
select t.as_user(t.u(2));
select t.throws('check-out with open balance blocked', format($$select public.check_out(%L)$$, :'c1'), 'folio balance must be zero before check-out');
select t.throws('front_desk cannot override the balance block', format($$select public.check_out(%L, true)$$, :'c1'), 'insufficient privileges');
select t.throws('check-out of a non checked-in reservation', format($$select public.check_out(%L)$$, :'a1'), 'only checked-in reservations can be checked out');
select public.record_payment(:'f1', 20000, 'cash', null);
select public.check_out(:'c1') as co \gset
select t.eq('check-out result', (:'co'::jsonb ->> 'status') || '/' || (:'co'::jsonb ->> 'balance_minor'), 'checked_out/0');
select t.q_eq('check-out: reservation checked_out', format($$select status from public.reservations where id = %L$$, :'c1'), 'checked_out');
select t.q_eq('check-out: room dirty', $$select status from public.rooms where id = t.u(121)$$, 'dirty');
select t.q_eq('check-out: folio closed', format($$select status from public.folios where id = %L$$, :'f1'), 'closed');
select t.q_eq('check-out: housekeeping task created', $$select task_type || '/' || status from public.housekeeping_tasks where room_id = t.u(121)$$, 'clean/open');
select t.q_eq('check-out: history + audit', format($$select (select count(*) from public.reservation_history where reservation_id = %1$L and action = 'checked_out')::text || (select count(*) from public.audit_logs where entity_id = %1$L and action = 'reservation.checked_out')::text$$, :'c1'), '11');
-- manager override with an unpaid balance
select t.as_user(t.u(5));
select public.check_out(:'c3', true) as co2 \gset
select t.eq('manager override checks out with the unpaid balance (1 night x 10000)', (:'co2'::jsonb ->> 'balance_minor'), '10000');
select t.q_eq('override audited', format($$select (details ->> 'balance_override') from public.audit_logs where entity_id = %L and action = 'reservation.checked_out'$$, :'c3'), 'true');

-- ===================================================== role denials (member, wrong role)
select t.mkres(70, 71) as d1 \gset
select t.as_user(t.u(3));
select t.throws('viewer cannot create_reservation', $$select public.create_reservation(t.u(101), t.u(110), t.d(80), t.d(81), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'insufficient privileges');
select t.throws('viewer cannot cancel', format($$select public.cancel_reservation(%L, 'because')$$, :'d1'), 'insufficient privileges');
select t.throws('viewer cannot assign_room', format($$select public.assign_room(%L, %L)$$, :'d1', t.u(120)), 'insufficient privileges');
select t.throws('viewer cannot check_in', format($$select public.check_in(%L, %L)$$, :'d1', t.u(120)), 'insufficient privileges');
select t.throws('viewer cannot check_out', format($$select public.check_out(%L)$$, :'c3'), 'insufficient privileges');
select t.throws('viewer cannot mark_no_show', format($$select public.mark_no_show(%L)$$, :'d1'), 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot create_reservation', $$select public.create_reservation(t.u(101), t.u(110), t.d(80), t.d(81), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'insufficient privileges');
select t.throws('housekeeping cannot cancel', format($$select public.cancel_reservation(%L, 'because')$$, :'d1'), 'insufficient privileges');
select t.throws('housekeeping cannot check_in', format($$select public.check_in(%L, %L)$$, :'d1', t.u(120)), 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot create_reservation', $$select public.create_reservation(t.u(101), t.u(110), t.d(80), t.d(81), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'insufficient privileges');
select t.throws('accountant cannot cancel', format($$select public.cancel_reservation(%L, 'because')$$, :'d1'), 'insufficient privileges');
select t.as_anon();
select t.throws('anon cannot call create_reservation', $$select public.create_reservation(t.u(101), t.u(110), t.d(80), t.d(81), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'permission denied%');
select t.throws('anon cannot call search_availability', $$select * from public.search_availability(t.u(101), t.d(80), t.d(81))$$, 'permission denied%');
select t.throws('anon cannot call check_in', format($$select public.check_in(%L)$$, :'d1'), 'permission denied%');
select t.throws('anon cannot reach the private implementation', format($$select private.cancel_reservation_impl(%L, 'because')$$, :'d1'), 'permission denied%');

-- ===================================================== cross-tenant denial (owner of B against A's ids; owner of A against B)
select t.as_user(t.u(7));
select t.throws('B: create_reservation on A property', $$select public.create_reservation(t.u(101), t.u(110), t.d(80), t.d(81), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'property not found');
select t.throws('B: search_availability on A property', $$select * from public.search_availability(t.u(101), t.d(80), t.d(81))$$, 'property not found');
select t.throws('B: cancel A reservation', format($$select public.cancel_reservation(%L, 'because')$$, :'d1'), 'reservation not found');
select t.throws('B: assign_room on A reservation', format($$select public.assign_room(%L, %L)$$, :'d1', t.u(220)), 'reservation not found');
select t.throws('B: check_in A reservation', format($$select public.check_in(%L, %L)$$, :'d1', t.u(220)), 'reservation not found');
select t.throws('B: check_out A reservation', format($$select public.check_out(%L)$$, :'c3'), 'reservation not found');
select t.throws('B: mark_no_show A reservation', format($$select public.mark_no_show(%L)$$, :'d1'), 'reservation not found');
select t.throws('B: get_dashboard of A', $$select public.get_dashboard(t.u(101))$$, 'property not found');
select t.as_user(t.u(1));
select t.throws('A: create_reservation on B property', $$select public.create_reservation(t.u(201), t.u(210), t.d(80), t.d(81), 1, 0, '{"first_name":"A","last_name":"B"}')$$, 'property not found');
select t.throws('A: cancel with unknown id', $$select public.cancel_reservation(t.u(999), 'because')$$, 'reservation not found');
select t.as_admin();
select t.q_eq('no reservation, guest or folio leaked into org B',
  $$select ((select count(*) from public.reservations where organization_id = t.u(200)) + (select count(*) from public.guests where organization_id = t.u(200)) + (select count(*) from public.folios where organization_id = t.u(200)))::text$$, '0');
rollback;
