-- Signed AI usage, reserve-then-settle (owner decision 2026-12-14; Vera M2, M4, F2, F4).
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'su-owner@example.test');
select t.mk_user(t.u(3), 'su-viewer@example.test');
select t.mk_user(t.u(7), 'su-other@example.test');
select t.as_user(t.u(1));
select public.create_organization('Signed Org', 'HotelSync Grand Hotel', 'America/New_York', 'USD', false) as org \gset
select public.create_organization('Other Org', 'Other Hotel', 'America/New_York', 'USD', false) as org2 \gset
select t.as_admin();
insert into public.organization_members (organization_id, user_id, role) values (:'org', t.u(3), 'viewer');
delete from public.ai_usage where created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

-- Without the secret in Vault, reserving fails closed, so the Functions never call Claude.
select t.as_user(t.u(3));
select t.throws('no secret configured -> reservation refused', format($$select t.reserve(t.reserve_payload('hotel', %L, 'concierge', 'm', 10))$$, :'org'), 'usage signing is not configured');

select t.as_admin();
select t.set_signing_secret();
select t.as_user(t.u(3));

-- Happy path: the reservation holds the worst possible cost until it is settled with the real cost.
select t.reserve(t.reserve_payload('hotel', :'org', 'concierge', 'claude-haiku-5-5', 5000)) as res \gset
select t.eq('reservation counts its worst possible cost at once', public.ai_spend_today('hotel', :'org')::text, '5000');
select t.ok('settled with the real usage', t.settle(t.settle_payload(:'res', 1000, 100, 200)) = :'res'::uuid);
select t.eq('spend is now the real cost', public.ai_spend_today('hotel', :'org')::text, '200');
select t.throws('a reservation settles only once', format($$select t.settle(t.settle_payload(%L, 1, 1, 1))$$, :'res'), 'reservation not found or already settled');

-- Forgery and tampering: the unsigned paths are gone, and members cannot sign without the secret.
select t.throws('unsigned public.record_ai_usage no longer exists', format($$select public.record_ai_usage('hotel', %L, 'a', 'm', 1, 1, 100000000)$$, :'org'), '%does not exist%');
select t.throws('unsigned platform-spend query no longer exists (F4 oracle)', $$select public.hotel_platform_budget_allows(0, 1)$$, '%does not exist%');
select t.reserve_payload('hotel', :'org', 'concierge', 'm', 10) as small \gset
select t.throws('signed with a guessed secret -> refused', format($$select public.reserve_ai_usage(%L, t.sign(%L, 'guessed-secret-0123456789abcdef-xx'))$$, :'small', :'small'), 'invalid usage signature');
select t.throws('payload changed after signing (cap raised) -> refused',
  format($$select public.reserve_ai_usage(replace(%L, '"cap_usd_micros": 100000000', '"cap_usd_micros": 99999999'), t.sign(%L))$$, :'small', :'small'), 'invalid usage signature');
select t.ok('(control: the tampered text really differs)', replace(:'small', '"cap_usd_micros": 100000000', '"cap_usd_micros": 99999999') <> :'small');
select t.throws('malformed signature -> refused', format($$select public.reserve_ai_usage(%L, 'abc')$$, :'small'), 'invalid usage signature');
select t.throws('a reserve payload cannot be used to settle', format($$select public.settle_ai_usage(%L, t.sign(%L))$$, :'small', :'small'), 'invalid usage record');

-- Replay and binding.
select t.ok('first use of a signed reservation', t.reserve(:'small') is not null);
select t.throws('replaying the same signed reservation -> refused', format($$select t.reserve(%L)$$, :'small'), 'usage record already used');
select t.reserve_payload('hotel', :'org', 'c', 'm', 1, p_user => t.u(1)) as other_user \gset
select t.throws('validly signed reservation for ANOTHER user -> refused', format($$select t.reserve(%L)$$, :'other_user'), 'usage record belongs to another user');
select t.reserve_payload('hotel', :'org', 'c', 'm', 1, p_issued => now() - interval '10 minutes') as old \gset
select t.throws('validly signed but 10 minutes old -> refused', format($$select t.reserve(%L)$$, :'old'), 'usage record expired');
select t.throws('per-call limit still applies', format($$select t.reserve(t.reserve_payload('hotel', %L, 'c', 'm', 500001))$$, :'org'), 'invalid usage record');
select t.as_user(t.u(1));
select t.throws('another user cannot settle my reservation', format($$select t.settle(t.settle_payload(%L, 1, 1, 1))$$, :'res'), 'reservation not found or already settled');
select t.as_user(t.u(7));
select t.throws('non-member cannot reserve for the org even when signed', format($$select t.reserve(t.reserve_payload('hotel', %L, 'c', 'm', 1))$$, :'org'), 'organization not found');
select t.as_anon();
select t.throws('anon cannot reserve', format($$select public.reserve_ai_usage(%L, 'x')$$, :'small'), 'permission denied%');
select t.throws('anon cannot settle', format($$select public.settle_ai_usage(%L, 'x')$$, :'small'), 'permission denied%');

-- Caps are enforced IN the database, before the call (F2). Spend so far today in org: 200 + 10 (open) = 210.
select t.as_user(t.u(3));
select t.throws('organization cap: a call that could exceed it is refused', format($$select t.reserve(t.reserve_payload('hotel', %L, 'c', 'm', 100, p_cap => 300))$$, :'org'), 'daily AI budget reached');
select t.ok('organization cap: a call that fits is reserved', t.reserve(t.reserve_payload('hotel', :'org', 'c', 'm', 90, p_cap => 300)) is not null);
select t.as_user(t.u(1));
select t.throws('platform cap counts OTHER tenants'' spend (300 so far today)', format($$select t.reserve(t.reserve_payload('hotel', %L, 'c', 'm', 1, p_platform => 300))$$, :'org2'), 'daily AI budget reached');
select t.ok('platform cap: room left -> reserved', t.reserve(t.reserve_payload('hotel', :'org2', 'c', 'm', 1, p_platform => 301)) is not null);

-- Rate limit is checked BEFORE the call (F2): the 61st reservation in 10 minutes is refused.
select t.as_user(t.u(3));
select count(*) as n_before from public.ai_usage where user_id = t.u(3) \gset
select t.ok('fill up to 60 rows for this user', (select count(t.reserve(t.reserve_payload('hotel', :'org', 'c', 'm', 0))) from generate_series(1, 60 - :n_before)) = 60 - :n_before);
select t.throws('61st reservation in 10 minutes -> refused before any call', format($$select t.reserve(t.reserve_payload('hotel', %L, 'c', 'm', 0))$$, :'org'), 'usage rate limit reached');

-- Members still cannot write ai_usage directly (e.g. to settle or delete their own reservations).
select t.throws('members cannot update usage rows', format($$update public.ai_usage set cost_usd_micros = 0 where id = %L$$, :'res'), 'permission denied%');
select t.throws('members cannot delete usage rows', format($$delete from public.ai_usage where id = %L$$, :'res'), 'permission denied%');
rollback;
