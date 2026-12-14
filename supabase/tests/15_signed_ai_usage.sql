-- Signed AI usage records (owner decision 2026-12-14; closes Vera M2) and the platform-wide hotel cap (Vera M4).
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'su-owner@example.test');
select t.mk_user(t.u(3), 'su-viewer@example.test');
select t.mk_user(t.u(7), 'su-other@example.test');
select t.as_user(t.u(1));
select public.create_organization('Signed Org', 'HotelSync Grand Hotel', 'America/New_York', 'USD', false) as org \gset
select t.as_admin();
insert into public.organization_members (organization_id, user_id, role) values (:'org', t.u(3), 'viewer');

-- Without the secret in Vault, recording fails closed.
select t.as_user(t.u(3));
select t.throws('no secret configured -> refused', format($$select t.record_usage('hotel', %L, 'concierge', 'm', 10, 10, 10)$$, :'org'), 'usage signing is not configured');

select t.as_admin();
select t.set_signing_secret();
select t.as_user(t.u(3));
select t.ok('correctly signed record is accepted', t.record_usage('hotel', :'org', 'concierge', 'claude-haiku-5-5', 1000, 100, 200) is not null);
select t.eq('spend reflects it', public.ai_spend_today('hotel', :'org')::text, '200');

-- Forgery: the old unsigned path is gone, and a member cannot sign without the secret.
select t.throws('unsigned public.record_ai_usage no longer exists', format($$select public.record_ai_usage('hotel', %L, 'a', 'm', 1, 1, 100000000)$$, :'org'), '%does not exist%');
select t.usage_payload('hotel', :'org', 'concierge', 'm', 1000, 100, 400000) as big \gset
select t.throws('signed with a guessed secret -> refused', format($$select public.record_ai_usage_signed(%L, t.sign(%L, 'guessed-secret-0123456789abcdef-xx'))$$, :'big', :'big'), 'invalid usage signature');
select t.usage_payload('hotel', :'org', 'concierge', 'm', 1000, 100, 200) as small \gset
select t.throws('payload changed after signing (cost raised) -> refused',
  format($$select public.record_ai_usage_signed(replace(%L, '"cost_usd_micros": 200', '"cost_usd_micros": 400000'), t.sign(%L))$$, :'small', :'small'), 'invalid usage signature');
select t.ok('(control: the tampered text really differs)', replace(:'small', '"cost_usd_micros": 200', '"cost_usd_micros": 400000') <> :'small');
select t.throws('malformed signature -> refused', format($$select public.record_ai_usage_signed(t.usage_payload('hotel', %L, 'c', 'm', 1, 1, 1), 'abc')$$, :'org'), 'invalid usage signature');

-- Replay and binding.
select t.usage_payload('hotel', :'org', 'concierge', 'claude-haiku-5-5', 10, 10, 10) as pl \gset
select t.ok('first use of a signed record', public.record_ai_usage_signed(:'pl', t.sign(:'pl')) is not null);
select t.throws('replaying the same signed record -> refused', format($$select public.record_ai_usage_signed(%L, t.sign(%L))$$, :'pl', :'pl'), 'usage record already used');
select t.usage_payload('hotel', :'org', 'c', 'm', 1, 1, 1, now(), t.u(1)) as other_user \gset
select t.throws('validly signed record for ANOTHER user -> refused', format($$select public.record_ai_usage_signed(%L, t.sign(%L))$$, :'other_user', :'other_user'), 'usage record belongs to another user');
select t.usage_payload('hotel', :'org', 'c', 'm', 1, 1, 1, now() - interval '10 minutes') as old \gset
select t.throws('validly signed but 10 minutes old -> refused', format($$select public.record_ai_usage_signed(%L, t.sign(%L))$$, :'old', :'old'), 'usage record expired');
select t.throws('per-call cap still applies to signed records', format($$select t.record_usage('hotel', %L, 'c', 'm', 1000, 100, 500001)$$, :'org'), 'invalid usage record');
select t.as_user(t.u(7));
select t.throws('non-member cannot record for the org even when signed', format($$select t.record_usage('hotel', %L, 'c', 'm', 1, 1, 1)$$, :'org'), 'organization not found');
select t.as_anon();
select t.throws('anon cannot record', format($$select public.record_ai_usage_signed(%L, 'x')$$, :'pl'), 'permission denied%');

-- Platform-wide hotel cap (Vera M4): one bit, across all organizations.
select t.as_user(t.u(7));
select t.ok('an outsider sees only allowed/refused, and other tenants'' spend counts toward the platform cap',
  public.hotel_platform_budget_allows(0, 1000) and not public.hotel_platform_budget_allows(1, 210));
select t.throws('negative inputs refused', $$select public.hotel_platform_budget_allows(-1, 10)$$, 'invalid input');
select t.as_anon();
select t.throws('anon cannot query the platform cap', $$select public.hotel_platform_budget_allows(0, 10)$$, 'permission denied%');
rollback;
