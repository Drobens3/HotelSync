-- Shared fixture for the Phase 4 test files (08+). Included right after _helpers.sql, inside the test transaction.
--   org A (100) / property A (101, America/New_York, USD):  u1 owner, u2 front_desk, u3 viewer, u4 housekeeping,
--                                                           u5 manager, u6 accountant
--   org B (200) / property B (201):                         u7 owner
--   room types A: STD (110, 10000/night, max 2), DLX (111, 15000/night, max 3); B: STD (210, 9000)
--   rooms A: 101,102,103 STD (120,121,122), 201 DLX (123), 104 STD out_of_order (124); B: 101 (220)
select t.mk_user(t.u(1), 'owner@example.test');
select t.mk_user(t.u(2), 'fd@example.test');
select t.mk_user(t.u(3), 'viewer@example.test');
select t.mk_user(t.u(4), 'hk@example.test');
select t.mk_user(t.u(5), 'mgr@example.test');
select t.mk_user(t.u(6), 'acct@example.test');
select t.mk_user(t.u(7), 'ownerb@example.test');
select t.mk_org(t.u(100), t.u(101), t.u(1), 'Alpha');
select t.mk_org(t.u(200), t.u(201), t.u(7), 'Bravo');
insert into public.organization_members (organization_id, user_id, role) values
  (t.u(100), t.u(2), 'front_desk'), (t.u(100), t.u(3), 'viewer'), (t.u(100), t.u(4), 'housekeeping'),
  (t.u(100), t.u(5), 'manager'), (t.u(100), t.u(6), 'accountant');
insert into public.room_types (id, organization_id, property_id, code, name, base_rate_minor, max_occupancy) values
  (t.u(110), t.u(100), t.u(101), 'STD', 'Standard', 10000, 2),
  (t.u(111), t.u(100), t.u(101), 'DLX', 'Deluxe',   15000, 3),
  (t.u(210), t.u(200), t.u(201), 'STD', 'Standard',  9000, 2);
insert into public.rooms (id, organization_id, property_id, room_type_id, number, floor, status) values
  (t.u(120), t.u(100), t.u(101), t.u(110), '101', 1, 'available'),
  (t.u(121), t.u(100), t.u(101), t.u(110), '102', 1, 'available'),
  (t.u(122), t.u(100), t.u(101), t.u(110), '103', 1, 'available'),
  (t.u(123), t.u(100), t.u(101), t.u(111), '201', 2, 'available'),
  (t.u(124), t.u(100), t.u(101), t.u(110), '104', 1, 'out_of_order'),
  (t.u(220), t.u(200), t.u(201), t.u(210), '101', 1, 'available');

-- Business date of property A (America/New_York) plus n days.
create function t.d(n int) returns date language sql stable security definer as
$$ select private.property_today(t.u(101)) + n $$;

-- Create a reservation through the RPC as the current user (property A, new fictional guest).
create function t.mkres(p_in int, p_out int, p_type uuid default t.u(110), p_room uuid default null,
                        p_adults int default 1, p_children int default 0) returns uuid language sql as $$
  select public.create_reservation(t.u(101), p_type, t.d(p_in), t.d(p_out), p_adults, p_children,
           jsonb_build_object('first_name', 'Test', 'last_name', 'Guest' || p_in || '-' || p_out, 'email', 'g' || p_in || p_out || '@example.com'),
           null, p_room, 'direct');
$$;
