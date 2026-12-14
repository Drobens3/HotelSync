-- Reservations: roles, double-booking prevention, constraints, transitions, same-property references.
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'owner@example.test');
select t.mk_user(t.u(2), 'fd@example.test');
select t.mk_user(t.u(3), 'viewer@example.test');
select t.mk_user(t.u(4), 'hk@example.test');
select t.mk_org(t.u(100), t.u(101), t.u(1));
insert into public.organization_members values (t.u(100), t.u(2), 'front_desk'), (t.u(100), t.u(3), 'viewer'), (t.u(100), t.u(4), 'housekeeping');
-- A second property in the same org, and a second org.
insert into public.properties (id, organization_id, name, timezone, currency) values (t.u(102), t.u(100), 'Second', 'UTC', 'USD');
insert into public.room_types (id, organization_id, property_id, code, name, base_rate_minor, max_occupancy) values
  (t.u(110), t.u(100), t.u(101), 'STD', 'Standard', 10000, 2), (t.u(111), t.u(100), t.u(102), 'STD', 'Standard', 10000, 2);
insert into public.rooms (id, organization_id, property_id, room_type_id, number, floor) values
  (t.u(120), t.u(100), t.u(101), t.u(110), '101', 1), (t.u(121), t.u(100), t.u(102), t.u(111), '101', 1);
insert into public.guests (id, organization_id, property_id, first_name, last_name) values
  (t.u(130), t.u(100), t.u(101), 'Gina', 'Guest'), (t.u(131), t.u(100), t.u(102), 'Other', 'Prop');

create function t.res(p_code text, p_in date, p_out date, p_status text default 'confirmed', p_room uuid default t.u(120),
                      p_total bigint default 10000, p_cur text default 'USD', p_guest uuid default t.u(130)) returns text language sql security definer as $$
  insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, room_id,
                                   check_in, check_out, status, total_minor, currency)
  values (t.u(100), t.u(101), 'RS-' || p_code, p_guest, t.u(110), p_room, p_in, p_out, p_status, p_total, p_cur)
  returning id::text;
$$;

-- Roles: clients can no longer insert or update reservations/rooms directly (see 08/09 for the RPC path).
select t.as_user(t.u(2));
select t.throws('front_desk cannot insert a reservation directly',
  $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, room_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'RS-X', t.u(130), t.u(110), t.u(120), '2027-01-10', '2027-01-12', 10000, 'USD')$$, 'permission denied%');
select t.as_user(t.u(3));
select t.throws('viewer cannot insert a reservation', $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'RS-V', t.u(130), t.u(110), '2027-01-10', '2027-01-12', 10000, 'USD')$$, 'permission denied%');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot insert a reservation', $$insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, total_minor, currency)
    values (t.u(100), t.u(101), 'RS-H', t.u(130), t.u(110), '2027-01-10', '2027-01-12', 10000, 'USD')$$, 'permission denied%');
select t.throws('housekeeping cannot update room status directly (update_room_status only)',
  $$update public.rooms set status = 'clean' where id = t.u(120)$$, 'permission denied%');
select t.as_admin();
select t.ok('fixture reservation FD-1 created (privileged path)', t.res('FD-1', '2027-01-10', '2027-01-12') is not null);
select t.as_user(t.u(2));
insert into public.guests (organization_id, property_id, first_name, last_name) values (t.u(100), t.u(101), 'New', 'Guest');
select t.q_eq('front_desk can insert a guest', $$select count(*)::text from public.guests where first_name = 'New'$$, '1');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot change room number (no UPDATE grant)', $$update public.rooms set number = '999' where id = t.u(120)$$, 'permission denied%');
select t.as_user(t.u(3));
update public.guests set first_name = 'Hacked' where id = t.u(130);
select t.as_admin();
select t.q_eq('viewer guest update ignored', $$select first_name from public.guests where id = t.u(130)$$, 'Gina');

-- Double booking
select t.as_admin();
select t.throws('overlapping reservation on same room rejected', $$select t.res('OV-1', '2027-01-11', '2027-01-13')$$, '%reservations_no_room_overlap%');
select t.throws('contained reservation rejected', $$select t.res('OV-2', '2027-01-10', '2027-01-11')$$, '%reservations_no_room_overlap%');
select t.throws('enclosing reservation rejected', $$select t.res('OV-3', '2027-01-09', '2027-01-20')$$, '%reservations_no_room_overlap%');
select t.ok('back-to-back (check-in on prior check-out day) allowed', t.res('BB-1', '2027-01-12', '2027-01-14') is not null);
select t.ok('back-to-back before existing stay allowed', t.res('BB-2', '2027-01-08', '2027-01-10') is not null);
select t.throws('overlap with pending reservation rejected', $$select t.res('PE-1', '2027-01-13', '2027-01-15', 'pending')$$, '%reservations_no_room_overlap%');
select t.ok('cancelled reservation does not block', t.res('CA-1', '2027-01-10', '2027-01-12', 'cancelled') is not null);
select t.ok('no_show reservation does not block', t.res('NS-1', '2027-01-10', '2027-01-12', 'no_show') is not null);
select t.ok('checked_out history does not block', t.res('CO-1', '2027-01-10', '2027-01-12', 'checked_out') is not null);
select t.ok('unassigned reservations (room_id null) never conflict',
  t.res('UN-1', '2027-01-10', '2027-01-12', 'confirmed', null) is not null and t.res('UN-2', '2027-01-10', '2027-01-12', 'confirmed', null) is not null);
select t.as_admin();
update public.reservations set status = 'cancelled' where confirmation_code = 'RS-FD-1';
select t.ok('cancelling frees the dates for a new booking', t.res('RE-1', '2027-01-10', '2027-01-12') is not null);
select t.throws('cancelled -> confirmed illegal (cannot resurrect over a new booking)',
  $$update public.reservations set status = 'confirmed' where confirmation_code = 'RS-FD-1'$$, '%illegal reservation status transition%');

-- Data constraints
select t.as_admin();
select t.throws('check_out must be after check_in', $$select t.res('D-1', '2027-05-02', '2027-05-02')$$, '%check%');
select t.throws('check_out before check_in rejected', $$select t.res('D-2', '2027-05-03', '2027-05-02')$$, '%check%');
select t.throws('negative money rejected', $$select t.res('M-1', '2027-05-01', '2027-05-02', 'confirmed', t.u(120), -1)$$, '%total_minor%');
select t.throws('bad currency rejected', $$select t.res('M-2', '2027-05-01', '2027-05-02', 'confirmed', t.u(120), 1, 'usd')$$, '%currency%');
select t.throws('checked_in requires a room', $$select t.res('R-1', '2027-05-01', '2027-05-02', 'checked_in', null)$$, '%check%');
select t.throws('duplicate confirmation code per property rejected', $$select t.res('FD-1', '2027-06-01', '2027-06-02')$$, '%duplicate key%');
select t.throws('room of another property of the same org rejected (composite FK)',
  $$select t.res('X-1', '2027-07-01', '2027-07-02', 'confirmed', t.u(121))$$, '%foreign key%');
select t.throws('guest of another property rejected (composite FK)',
  $$select t.res('X-2', '2027-07-01', '2027-07-02', 'confirmed', t.u(120), 1, 'USD', t.u(131))$$, '%foreign key%');
select t.as_user(t.u(2));
select t.throws('reservation cannot move to another organization (no UPDATE grant)',
  $$update public.reservations set organization_id = t.u(1) where confirmation_code = 'RS-BB-1'$$, 'permission denied%');
select t.throws('clients cannot delete reservations', $$delete from public.reservations$$, 'permission denied%');
select t.as_user(t.u(1));
select t.throws('negative base rate rejected for room types (owner path)',
  $$insert into public.room_types (organization_id, property_id, code, name, base_rate_minor, max_occupancy) values (t.u(100), t.u(101), 'NEG', 'x', -5, 2)$$,
  '%base_rate_minor%');

-- Transitions
select t.as_admin();
with u as (update public.reservations set status = 'checked_in' where confirmation_code = 'RS-BB-1' returning 1)
select t.ok('confirmed -> checked_in ok', (select count(*) from u) = 1);
with u as (update public.reservations set status = 'checked_out' where confirmation_code = 'RS-BB-1' returning 1)
select t.ok('checked_in -> checked_out ok', (select count(*) from u) = 1);
select t.throws('checked_out -> confirmed illegal', $$update public.reservations set status = 'confirmed' where confirmation_code = 'RS-BB-1'$$, '%illegal reservation status transition%');
select t.throws('cancelled -> confirmed illegal', $$update public.reservations set status = 'confirmed' where confirmation_code = 'RS-CA-1'$$, '%illegal reservation status transition%');
select t.throws('confirmed -> checked_out (skipping check-in) illegal', $$update public.reservations set status = 'checked_out' where confirmation_code = 'RS-BB-2'$$, '%illegal reservation status transition%');
select t.throws('extension re-checks availability through the exclusion constraint',
  $$update public.reservations set check_out = '2027-01-11' where confirmation_code = 'RS-BB-2'$$, '%reservations_no_room_overlap%');
select t.throws('room move re-checks availability through the exclusion constraint',
  $$update public.reservations set room_id = t.u(120), check_in = '2027-01-10', check_out = '2027-01-12' where confirmation_code = 'RS-UN-1'$$,
  '%reservations_no_room_overlap%');
rollback;
