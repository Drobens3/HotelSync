-- Reservation conflict prevention with a GiST exclusion constraint.
-- Half-open stays [check_in, check_out): a guest leaving on the 12th and one
-- arriving on the 12th do NOT overlap.
\set ON_ERROR_STOP off
drop schema if exists ex_booking cascade;
create schema ex_booking;
set search_path = ex_booking;
create extension if not exists btree_gist;

create table rooms (id int primary key, number text not null);
create table reservation_rooms (
  id serial primary key,
  room_id int not null references rooms(id),
  check_in date not null,
  check_out date not null,
  status text not null check (status in ('pending','confirmed','checked_in','checked_out','cancelled','no_show')),
  check (check_out > check_in),
  constraint no_overlapping_stays exclude using gist (
    room_id with =,
    daterange(check_in, check_out, '[)') with &&
  ) where (status in ('pending','confirmed','checked_in'))
);
insert into rooms values (101, '101'), (102, '102');

\echo '--- A: first booking room 101, Dec 10-12 (expect success)'
insert into reservation_rooms (room_id, check_in, check_out, status) values (101, '2026-12-10', '2026-12-12', 'confirmed');
\echo '--- B: overlapping booking room 101, Dec 11-13 (expect ERROR: conflicting key value violates exclusion constraint)'
insert into reservation_rooms (room_id, check_in, check_out, status) values (101, '2026-12-11', '2026-12-13', 'confirmed');
\echo '--- C: back-to-back booking room 101, Dec 12-14 (expect success)'
insert into reservation_rooms (room_id, check_in, check_out, status) values (101, '2026-12-12', '2026-12-14', 'confirmed');
\echo '--- D: same dates, other room 102 (expect success)'
insert into reservation_rooms (room_id, check_in, check_out, status) values (102, '2026-12-11', '2026-12-13', 'pending');
\echo '--- E: cancelled reservation does not block (cancel A, then rebook Dec 10-12)'
update reservation_rooms set status = 'cancelled' where id = 1;
insert into reservation_rooms (room_id, check_in, check_out, status) values (101, '2026-12-10', '2026-12-12', 'confirmed');
\echo '--- F: invalid date range (expect ERROR: check constraint)'
insert into reservation_rooms (room_id, check_in, check_out, status) values (102, '2026-12-20', '2026-12-20', 'confirmed');
\echo '--- Final state'
select id, room_id, check_in, check_out, status from reservation_rooms order by id;
drop schema ex_booking cascade;
