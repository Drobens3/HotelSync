-- create_organization: validation, 3-org cap, slugs, demo override, property constraints.
begin;
\i _helpers.sql
select t.mk_user(t.u(1), 'a@example.test');
select t.mk_user(t.u(2), 'b@example.test');

select t.as_user(t.u(1));
select t.throws('name too short', $$select public.create_organization('x', 'Prop', 'UTC', 'USD', false)$$, 'organization name must be 2-120 characters');
select t.throws('property name too short', $$select public.create_organization('Org', ' ', 'UTC', 'USD', false)$$, 'property name must be 2-120 characters');
select t.throws('invalid timezone', $$select public.create_organization('Org', 'Prop', 'Mars/Olympus', 'USD', false)$$, 'invalid timezone%');
select t.throws('invalid currency', $$select public.create_organization('Org', 'Prop', 'UTC', 'US', false)$$, 'invalid currency%');
select t.throws('lowercase-garbage currency', $$select public.create_organization('Org', 'Prop', 'UTC', '1$%', false)$$, 'invalid currency%');
select t.q_eq('failed calls created nothing', $$select count(*)::text from public.organizations$$, '0');

select public.create_organization('  Same Name  ', 'Plain Inn', 'Europe/Berlin', 'eur', false) as o1 \gset
select public.create_organization('Same Name', 'Plain Inn 2', 'Asia/Tokyo', 'JPY', null) as o2 \gset
select t.q_eq('slugs are unique for identical names', $$select count(distinct slug)::text from public.organizations$$, '2');
select t.q_eq('org name trimmed', format($$select name from public.organizations where id = %L$$, :'o1'), 'Same Name');
select t.q_eq('currency upper-cased; no demo => empty hotel, no location',
  format($$select currency || ' ' || timezone || ' ' || total_rooms || ' ' || coalesce(latitude::text, 'null') from public.properties where organization_id = %L$$, :'o1'),
  'EUR Europe/Berlin 0 null');
select t.q_eq('null demo flag treated as false', format($$select count(*)::text from public.rooms where organization_id = %L$$, :'o2'), '0');
select public.create_organization('Third', 'Third Inn', 'UTC', 'USD', true) as o3 \gset
select t.q_eq('demo flag overrides tz + currency', format($$select timezone || ' ' || currency from public.properties where organization_id = %L$$, :'o3'), 'America/New_York USD');
select t.throws('4th organization rejected', $$select public.create_organization('Fourth', 'Fourth Inn', 'UTC', 'USD', false)$$, '%maximum of 3 organizations%');
select t.q_eq('still exactly 3 orgs', $$select count(*)::text from public.organizations$$, '3');

select t.as_user(t.u(2));
select public.create_organization('Other User Org', 'Other Inn', 'UTC', 'USD', false) as ob \gset
select t.ok('cap is per user: another user can still create', :'ob' is not null);

-- Property validation (owner path)
select t.throws('property insert with bad timezone rejected',
  format($$insert into public.properties (organization_id, name, timezone, currency) values (%L, 'Bad', 'Nowhere/City', 'USD')$$, :'ob'), 'invalid timezone%');
select t.throws('property currency must be 3 uppercase letters',
  format($$insert into public.properties (organization_id, name, timezone, currency) values (%L, 'Bad', 'UTC', 'usd')$$, :'ob'), '%currency%');
select t.throws('latitude out of range',
  format($$insert into public.properties (organization_id, name, timezone, currency, latitude, longitude) values (%L, 'Bad', 'UTC', 'USD', 91, 0)$$, :'ob'), '%latitude%');
select t.throws('longitude out of range',
  format($$insert into public.properties (organization_id, name, timezone, currency, latitude, longitude) values (%L, 'Bad', 'UTC', 'USD', 0, -181)$$, :'ob'), '%longitude%');
insert into public.properties (organization_id, name, timezone, currency, latitude, longitude) values (:'ob', 'Good', 'UTC', 'USD', 51.5, -0.12);
select t.q_eq('owner can read both properties', format($$select count(*)::text from public.properties where organization_id = %L$$, :'ob'), '2');
select t.throws('currency of a property is immutable for clients',
  format($$update public.properties set currency = 'EUR' where organization_id = %L$$, :'ob'), 'permission denied%');
select t.as_admin();
select t.q_eq('audit trail: 3 org.created for user 1',
  $$select count(*)::text from public.audit_logs where actor_id = t.u(1) and action = 'organization.created'$$, '3');
rollback;
