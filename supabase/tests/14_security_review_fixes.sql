-- Vera's Phases 4-7 review: M3 (audit log visibility), L2 (inspect task). M2: see 15_signed_ai_usage.sql.
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'rv-owner@example.test');
select t.mk_user(t.u(3), 'rv-viewer@example.test');
select t.mk_user(t.u(4), 'rv-hk@example.test');
select t.mk_user(t.u(5), 'rv-acct@example.test');
select t.as_user(t.u(1));
select public.create_organization('Review Org', 'HotelSync Grand Hotel', 'America/New_York', 'USD', true) as org \gset
select t.as_admin();
insert into public.organization_members (organization_id, user_id, role) values
  (:'org', t.u(3), 'viewer'), (:'org', t.u(4), 'housekeeping'), (:'org', t.u(5), 'accountant');

-- ---- M3: audit details hidden from housekeeping and viewer
select t.as_user(t.u(1));
select t.q_eq('owner reads the audit log', format($$select (count(*) > 0)::text from public.audit_logs where organization_id = %L$$, :'org'), 'true');
select t.as_user(t.u(5));
select t.q_eq('accountant reads the audit log', format($$select (count(*) > 0)::text from public.audit_logs where organization_id = %L$$, :'org'), 'true');
select t.as_user(t.u(4));
select t.q_eq('housekeeping reads 0 audit rows', $$select count(*)::text from public.audit_logs$$, '0');
select t.as_user(t.u(3));
select t.q_eq('viewer reads 0 audit rows', $$select count(*)::text from public.audit_logs$$, '0');

-- ---- M2 is now covered by 15_signed_ai_usage.sql (unsigned recording was removed in migration 20261219000001).

-- ---- L2: housekeeping cannot jump a dirty room to inspected through an inspect task
select t.as_admin();
select r.id as dirty_room, r.property_id as prop from public.rooms r where r.organization_id = :'org' and r.status = 'dirty' order by r.number limit 1 \gset
select t.as_user(t.u(1));
select (public.create_housekeeping_task(:'dirty_room', 'inspect', null, null)) as task \gset
select t.as_user(t.u(4));
select public.complete_housekeeping_task(:'task');
select t.as_admin();
select t.eq('dirty room stays dirty after housekeeping completes an inspect task', (select status from public.rooms where id = :'dirty_room'), 'dirty');
rollback;
