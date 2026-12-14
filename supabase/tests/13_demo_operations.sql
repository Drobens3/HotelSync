-- Demo data (Phase 4): folios, charges, payments and housekeeping tasks are consistent with reservations and rooms.
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'demo-owner@example.test');
select t.mk_user(t.u(4), 'demo-hk@example.test');
select t.as_user(t.u(1));
select public.create_organization('Demo Org', 'HotelSync Grand Hotel', 'America/New_York', 'USD', true) as org \gset
select id as prop from public.properties where organization_id = :'org' \gset
select t.as_admin();
insert into public.organization_members (organization_id, user_id, role) values (:'org', t.u(4), 'housekeeping');

select t.as_user(t.u(1));
select t.q_eq('a folio per in-house or departed stay',
  $$select ((select count(*) from public.folios) = (select count(*) from public.reservations where status in ('checked_in','checked_out')))::text$$, 'true');
select t.q_eq('open folios = checked-in reservations', $$select ((select count(*) from public.folios where status = 'open') = (select count(*) from public.reservations where status = 'checked_in'))::text$$, 'true');
select t.q_eq('96 open folios', $$select count(*)::text from public.folios where status = 'open'$$, '96');
select t.q_eq('room charges equal reservation totals for every folio',
  $$select count(*)::text from public.folios f join public.reservations r on r.id = f.reservation_id
    where (select coalesce(sum(amount_minor), 0) from public.folio_entries e where e.folio_id = f.id and e.category = 'room') <> r.total_minor$$, '0');
select t.q_eq('departed folios are closed and fully paid (balance 0)', $$select count(*)::text from public.folio_summary where status = 'closed' and balance_minor <> 0$$, '0');
select t.q_eq('some in-house folios have an open balance', $$select (count(*) > 0)::text from public.folio_summary where status = 'open' and balance_minor > 0$$, 'true');
select t.q_eq('some in-house folios are settled', $$select (count(*) > 0)::text from public.folio_summary where status = 'open' and balance_minor = 0$$, 'true');
select t.q_eq('there are payments, minibar and parking charges',
  $$select ((select count(*) from public.folio_entries where entry_type = 'payment') > 0 and (select count(*) from public.folio_entries where category = 'minibar') > 0 and (select count(*) from public.folio_entries where category = 'parking') > 0)::text$$, 'true');
select t.q_eq('no folio has a negative balance', $$select count(*)::text from public.folio_summary where balance_minor < 0$$, '0');
select t.q_eq('every open folio belongs to an occupied room', $$select count(*)::text from public.folios f join public.reservations r on r.id = f.reservation_id join public.rooms m on m.id = r.room_id where f.status = 'open' and m.status <> 'occupied'$$, '0');
select t.q_eq('demo ledger contains no card-like data', $$select count(*)::text from public.folio_entries where concat_ws(' ', description, reference) ~ '(\d[ -]?){13,}'$$, '0');
select t.q_eq('every dirty room has an open clean task', $$select count(*)::text from public.rooms r where r.status = 'dirty' and not exists (select 1 from public.housekeeping_tasks k where k.room_id = r.id and k.task_type = 'clean' and k.status <> 'done')$$, '0');
select t.q_eq('every clean room has an inspect task', $$select count(*)::text from public.rooms r where r.status = 'clean' and not exists (select 1 from public.housekeeping_tasks k where k.room_id = r.id and k.task_type = 'inspect' and k.status <> 'done')$$, '0');
select t.q_eq('tasks exist and some are in progress', $$select ((select count(*) from public.housekeeping_tasks) > 0 and (select count(*) from public.housekeeping_tasks where status = 'in_progress') > 0)::text$$, 'true');
select t.q_eq('dashboard in_house = checked-in stays not departing today (81 of 96 occupied rooms)', format($$select (public.get_dashboard(%L) -> 'in_house')::text$$, :'prop'), '81');

-- A real check-out on demo data works when the folio is settled; and is blocked when it is not.
select r.id as settled_res from public.reservations r join public.folio_summary s on s.reservation_id = r.id
  where r.status = 'checked_in' and s.balance_minor = 0 order by r.confirmation_code limit 1 \gset
select r.id as owing_res from public.reservations r join public.folio_summary s on s.reservation_id = r.id
  where r.status = 'checked_in' and s.balance_minor > 0 order by r.confirmation_code limit 1 \gset
select t.throws('demo check-out with a balance is blocked', format($$select public.check_out(%L)$$, :'owing_res'), 'folio balance must be zero before check-out');
select t.eq('demo check-out of a settled folio succeeds', (public.check_out(:'settled_res') ->> 'status'), 'checked_out');

-- Housekeeping role: rooms and tasks yes, guests / reservations / folios no.
select t.as_user(t.u(4));
select t.q_eq('housekeeping sees all 150 rooms', $$select count(*)::text from public.rooms$$, '150');
select t.q_eq('housekeeping sees tasks', $$select (count(*) > 0)::text from public.housekeeping_tasks$$, 'true');
select t.q_eq('housekeeping sees 0 guests (40 exist)', $$select count(*)::text from public.guests$$, '0');
select t.q_eq('housekeeping sees 0 reservations', $$select count(*)::text from public.reservations$$, '0');
select t.q_eq('housekeeping sees 0 folios', $$select count(*)::text from public.folios$$, '0');
select t.q_eq('housekeeping sees stays through room_stays (182)', $$select count(*)::text from public.room_stays$$, '182');
select t.as_admin();
select t.q_eq('demo has 40 guests for the owner', format($$select count(*)::text from public.guests where organization_id = %L$$, :'org'), '40');
rollback;
