-- Vera's Phases 4-7 review: M2 (usage recording bounds + rate limit), M3 (audit log visibility), L2 (inspect task).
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

-- ---- M2: per-call bounds, cost/token consistency, rate limit
select t.as_user(t.u(3));
select t.throws('viewer cannot record a 100 USD call', format($$select public.record_ai_usage('hotel', %L, 'concierge', 'm', 1000, 100, 100000000)$$, :'org'), 'invalid usage record');
select t.throws('cost above the per-call hotel cap refused', format($$select public.record_ai_usage('hotel', %L, 'concierge', 'm', 200000, 4096, 500001)$$, :'org'), 'invalid usage record');
select t.throws('cost inconsistent with tokens refused', format($$select public.record_ai_usage('hotel', %L, 'concierge', 'm', 10, 10, 10000)$$, :'org'), 'invalid usage record');
select t.throws('output tokens above the hotel limit refused', format($$select public.record_ai_usage('hotel', %L, 'concierge', 'm', 10, 5000, 1)$$, :'org'), 'invalid usage record');
select t.ok('a plausible record is accepted', public.record_ai_usage('hotel', :'org', 'concierge', 'claude-haiku-5-5', 1000, 100, 200) is not null);
select public.record_ai_usage('hotel', :'org', 'concierge', 'claude-haiku-5-5', 1000, 100, 200) from generate_series(1, 59);
select t.throws('61st record within 10 minutes is rate-limited', format($$select public.record_ai_usage('hotel', %L, 'concierge', 'm', 1, 1, 1)$$, :'org'), 'usage rate limit reached');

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
