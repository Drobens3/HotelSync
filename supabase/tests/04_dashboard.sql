-- get_dashboard on a hand-built fixture. Business date 2026-12-14, 10 rooms. Expected values computed by hand:
--   rooms: occupied 4 (r1-r4), available 2 (r5,r6), dirty 1 (r7), clean 1 (r8), out_of_order 1 (r9), out_of_service 1 (r10)
--   sellable = 10 - 2 = 8; occupancy = 4 / 8 = 50.0 %
--   arrivals today (status pending/confirmed/checked_in/checked_out, check_in = d): R3, R6, R7 = 3; arrived (checked_in/out): R3 = 1
--   departures today (check_out = d, checked_in/out): R4, R5 = 2; checked_out: R5 = 1
--   in_house (checked_in, check_in <= d < check_out): R1, R2, R3 = 3
--   revenue = 30001/3 + 45000/3 + 20001/2 = 10000 + 15000 + 10000 = 35000 (integer division)
--   adr = 35000/3 = 11666 ; revpar = 35000/8 = 4375
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'owner@example.test');
select t.mk_user(t.u(2), 'outsider@example.test');
select t.mk_org(t.u(100), t.u(101), t.u(1), 'Dash');
select t.mk_org(t.u(200), t.u(201), t.u(2), 'Other');
insert into public.room_types (id, organization_id, property_id, code, name, base_rate_minor, max_occupancy)
values (t.u(110), t.u(100), t.u(101), 'STD', 'Standard', 10000, 2);
insert into public.rooms (id, organization_id, property_id, room_type_id, number, floor, status)
select t.u(120 + n), t.u(100), t.u(101), t.u(110), n::text, 1,
       (array['occupied','occupied','occupied','occupied','available','available','dirty','clean','out_of_order','out_of_service'])[n]
from generate_series(1, 10) n;
-- another property in the same org must not leak into the numbers
insert into public.properties (id, organization_id, name, timezone, currency) values (t.u(102), t.u(100), 'Sibling', 'UTC', 'USD');
insert into public.room_types (id, organization_id, property_id, code, name, base_rate_minor, max_occupancy) values (t.u(111), t.u(100), t.u(102), 'STD', 'S', 1, 1);
insert into public.rooms (id, organization_id, property_id, room_type_id, number, floor, status) values (t.u(140), t.u(100), t.u(102), t.u(111), '1', 1, 'occupied');
insert into public.guests (id, organization_id, property_id, first_name, last_name) values (t.u(130), t.u(100), t.u(101), 'G', 'One');

create function t.r(p_code text, p_room int, p_in date, p_out date, p_status text, p_total bigint) returns void language sql as $$
  insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, room_id,
                                   check_in, check_out, status, total_minor, currency)
  values (t.u(100), t.u(101), p_code, t.u(130), t.u(110), case when p_room is null then null else t.u(120 + p_room) end,
          p_in, p_out, p_status, p_total, 'USD');
$$;
select t.r('R-001', 1, '2026-12-12', '2026-12-15', 'checked_in', 30001);
select t.r('R-002', 2, '2026-12-13', '2026-12-16', 'checked_in', 45000);
select t.r('R-003', 3, '2026-12-14', '2026-12-16', 'checked_in', 20001);
select t.r('R-004', 4, '2026-12-12', '2026-12-14', 'checked_in', 20000);
select t.r('R-005', 7, '2026-12-12', '2026-12-14', 'checked_out', 20000);
select t.r('R-006', 5, '2026-12-14', '2026-12-15', 'confirmed', 9999);
select t.r('R-007', null, '2026-12-14', '2026-12-16', 'pending', 9999);
select t.r('R-008', 6, '2026-12-14', '2026-12-16', 'cancelled', 9999);
select t.r('R-009', 6, '2026-12-14', '2026-12-16', 'no_show', 9999);
select t.r('R-010', 5, '2026-12-15', '2026-12-17', 'confirmed', 9999);

select t.as_user(t.u(1));
select public.get_dashboard(t.u(101), '2026-12-14') as dash \gset
select t.eq('dashboard JSON equals hand-computed expectation', :'dash'::jsonb::text, jsonb_build_object(
  'property', jsonb_build_object('id', t.u(101), 'name', 'Dash Property', 'timezone', 'America/New_York', 'currency', 'USD'),
  'business_date', '2026-12-14',
  'rooms', jsonb_build_object('total', 10, 'by_status', jsonb_build_object('available', 2, 'occupied', 4, 'dirty', 1,
           'clean', 1, 'inspected', 0, 'out_of_order', 1, 'out_of_service', 1)),
  'occupancy', jsonb_build_object('occupied', 4, 'sellable', 8, 'percent', 50.0),
  'arrivals', jsonb_build_object('expected', 3, 'checked_in', 1),
  'departures', jsonb_build_object('expected', 2, 'checked_out', 1),
  'in_house', 3,
  'revenue', jsonb_build_object('room_revenue_today_minor', 35000, 'adr_minor', 11666, 'revpar_minor', 4375))::text);
select t.q_eq('top-level keys exact',
  $$select string_agg(k, ',' order by k) from jsonb_object_keys(public.get_dashboard(t.u(101), '2026-12-14')) k$$,
  'arrivals,business_date,departures,in_house,occupancy,property,revenue,rooms');
select t.q_eq('percent is on a 0-100 scale with one decimal',
  $$select (public.get_dashboard(t.u(101), '2026-12-14') -> 'occupancy' ->> 'percent')$$, '50.0');
select t.q_eq('sibling property is scoped out', $$select (public.get_dashboard(t.u(102), '2026-12-14') -> 'rooms' ->> 'total')$$, '1');
select t.q_eq('another business date (12-15): in_house R1 gone, R2,R3 stay',
  $$select (public.get_dashboard(t.u(101), '2026-12-15') ->> 'in_house')$$, '2');
select t.q_eq('null business date = today in property timezone',
  $$select (public.get_dashboard(t.u(101), null) ->> 'business_date')$$, (now() at time zone 'America/New_York')::date::text);
select t.q_eq('empty-ish day: adr/revpar do not divide by zero',
  $$select (public.get_dashboard(t.u(101), '2030-01-01') -> 'revenue')::text$$,
  '{"adr_minor": 0, "revpar_minor": 0, "room_revenue_today_minor": 0}');
select t.throws('unknown property', $$select public.get_dashboard(t.u(999), null)$$, 'property not found');

select t.as_user(t.u(2));
select t.throws('non-member gets property not found', $$select public.get_dashboard(t.u(101), '2026-12-14')$$, 'property not found');
select t.as_admin();
rollback;
