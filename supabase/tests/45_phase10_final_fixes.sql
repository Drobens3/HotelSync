-- Phase 10 final fixes (migration 20261220000005): card numbers as JSON numbers (R1), strict reserved-key matching (R2),
-- upper-case UUIDs anywhere in proposal arguments (I-1). The whole file runs in a rolled-back transaction.
begin;
\i _helpers.sql
select t.set_signing_secret();
\i _fixture_ops.sql

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function t.sha(p_id uuid) returns text language sql security definer as $$ select args_sha256 from public.hotel_agent_proposals where id = p_id $$;
create function t.prop(p_conv text, p_tool text, p_args jsonb) returns uuid language sql as $$
  select ((public.create_hotel_proposal((select v::uuid from ctx where k = p_conv), p_tool, p_args, 'test proposal'))->>'id')::uuid $$;
create function t.approve(p_id uuid) returns text language sql as $$
  select (public.approve_hotel_proposal(p_id, t.sha(p_id)))->>'status' $$;
create function t.cid(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;
create function t.key(p text) returns text language sql as $$ select 'hotel-proposal:' || (select v from ctx where k = p) $$;

select t.as_user(t.u(1));
insert into ctx values ('c_owner', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(5));
insert into ctx values ('c_manager', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(2));
insert into ctx values ('c_front_desk', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(6));
insert into ctx values ('c_accountant', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'billing')::text);

select t.as_user(t.u(5));
select public.create_inventory_item(t.u(101), 'TWL-45', 'Bath towel', 'each', 'linen', 20, 100) as item \gset
select public.record_inventory_movement(:'item', 50, 'receipt') as r0 \gset
select t.as_user(t.u(2));
select t.mkres(0, 2) as r1 \gset
select public.check_in(:'r1', t.u(120)) as f1 \gset

-- ================================================================== R1. numbers and arrays of numbers
select t.as_admin();
select t.ok('R1: walker: a 16-digit JSON number', private.jsonb_has_card_text('{"title":"x","n":4111111111111111}'::jsonb));
select t.ok('R1: walker: a 13-digit JSON number', private.jsonb_has_card_text('{"n":4111111111119}'::jsonb));
select t.ok('R1: walker: a 17-digit JSON number', private.jsonb_has_card_text('{"n":12345678901234567}'::jsonb));
select t.ok('R1: walker: small numbers and booleans are fine', not private.jsonb_has_card_text('{"n":1250,"d":-2,"b":true,"f":12.5}'::jsonb));
select t.as_user(t.u(1));
select t.throws('R1: a card number as a JSON number is refused', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  '{"title":"x","n":4111111111111111}'::jsonb, 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('R1: a card number as an array of numbers is refused', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  '{"title":"x","n":[4111,1111,1111,1111]}'::jsonb, 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('R1: a 13 to 19 digit run in a number is refused', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  '{"title":"x","n":12345678901234567}'::jsonb, 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('R1: the summary is still checked', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  '{"title":"x"}'::jsonb, 'card 4111 1111 1111 1111')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.ok('R1: a normal proposal with small numbers is accepted', public.create_hotel_proposal(t.cid('c_owner'), 'create_work_order',
  '{"title":"Loose handle, room 101"}'::jsonb, 'Create a work order') is not null);
-- documented limit: separate short strings are not detected
select t.ok('R1 limit: an array of separate short strings is NOT detected (documented)', public.create_hotel_proposal(t.cid('c_owner'), 'create_work_order',
  '{"title":"x","n":["4111","1111","1111","1111"]}'::jsonb, 'Create a work order') is not null);

-- ================================================================== I-1. upper-case UUIDs anywhere
select t.as_user(t.u(5));
select upper(:'item') as ui \gset
select t.throws('I-1: nested object', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', %L, 'delta', -1, 'reason', 'usage', 'extra', jsonb_build_object('x', %L)), 'Use towel')$$, t.cid('c_manager'), :'item', :'ui'), 'ids must be lower-case UUIDs');
select t.throws('I-1: inside an array', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', %L, 'delta', -1, 'reason', 'usage', 'extra', jsonb_build_array(%L)), 'Use towel')$$, t.cid('c_manager'), :'item', :'ui'), 'ids must be lower-case UUIDs');
select t.throws('I-1: in braces', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', %L, 'delta', -1, 'reason', 'usage', 'note', '{' || %L || '}'), 'Use towel')$$, t.cid('c_manager'), :'item', :'ui'), 'ids must be lower-case UUIDs');
select t.throws('I-1: urn form', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', %L, 'delta', -1, 'reason', 'usage', 'note', 'urn:uuid:' || %L), 'Use towel')$$, t.cid('c_manager'), :'item', :'ui'), 'ids must be lower-case UUIDs');
select t.throws('I-1: top level (still refused)', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', %L, 'delta', -1, 'reason', 'usage'), 'Use towel')$$, t.cid('c_manager'), :'ui'), 'ids must be lower-case UUIDs');
select t.throws('I-1: a pasted upper-case id in a note is refused (accepted behaviour)', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', %L, 'delta', -1, 'reason', 'usage', 'note', 'see item ' || %L || ' please'), 'Use towel')$$, t.cid('c_manager'), :'item', :'ui'), 'ids must be lower-case UUIDs');
select t.ok('I-1: lower-case nested, array, braces and urn are accepted', public.create_hotel_proposal(t.cid('c_manager'), 'record_inventory_movement',
  jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'usage', 'extra', jsonb_build_object('x', :'item', 'l', jsonb_build_array(:'item')),
                     'note', 'ref {' || :'item' || '} urn:uuid:' || :'item'), 'Use towel') is not null);
select t.ok('I-1: ordinary upper-case words and hex-like text are accepted', public.create_hotel_proposal(t.cid('c_manager'), 'record_inventory_movement',
  jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'usage', 'note', 'ABCDEF-1234 bin A1B2C3D4'), 'Use towel') is not null);
select t.q_eq('I-1: no upper-case id was stored', $$select count(*)::text from public.hotel_agent_proposals where args::text ~ '[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}' and args::text ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' = false$$, '0');

-- ================================================================== R2. strict reserved key: folio postings
select t.as_user(t.u(6));
insert into ctx values ('pp0', t.prop('c_accountant', 'record_payment', jsonb_build_object('folio_id', :'f1', 'amount_minor', 300, 'method', 'cash'))::text);
select t.eq('R2: accountant approves a payment proposal without a reference', t.approve(t.cid('pp0')), 'approved');
select t.throws('R2: a reference passed for a proposal without one is refused', format($$select public.record_payment(%L, 300, 'cash', 'TERM-9', %L)$$, :'f1', t.key('pp0')), 'idempotency key is reserved%');
select t.ok('R2: the call without a reference posts', public.record_payment(:'f1', 300, 'cash', null, t.key('pp0')) is not null);
insert into ctx values ('pp1', t.prop('c_accountant', 'record_payment', jsonb_build_object('folio_id', :'f1', 'amount_minor', 100, 'method', 'cash', 'reference', ''))::text);
select t.eq('R2: a proposal with an empty reference is approved', t.approve(t.cid('pp1')), 'approved');
select t.ok('R2: an empty reference counts as none', public.record_payment(:'f1', 100, 'cash', null, t.key('pp1')) is not null);
insert into ctx values ('pp2', t.prop('c_accountant', 'record_payment', jsonb_build_object('folio_id', :'f1', 'amount_minor', 200, 'method', 'cash', 'reference', 'TERM-1'))::text);
select t.eq('R2: a proposal with a reference is approved', t.approve(t.cid('pp2')), 'approved');
select t.throws('R2: a missing reference is refused when the proposal carries one', format($$select public.record_payment(%L, 200, 'cash', null, %L)$$, :'f1', t.key('pp2')), 'idempotency key is reserved%');
select t.throws('R2: a different reference is refused', format($$select public.record_payment(%L, 200, 'cash', 'TERM-2', %L)$$, :'f1', t.key('pp2')), 'idempotency key is reserved%');
select t.ok('R2: the exact reference (trimmed) posts', public.record_payment(:'f1', 200, 'cash', ' TERM-1 ', t.key('pp2')) is not null);
select t.as_user(t.u(2));
insert into ctx values ('pc', t.prop('c_front_desk', 'post_charge', jsonb_build_object('folio_id', :'f1', 'category', 'spa', 'amount_minor', 900, 'description', 'Spa'))::text);
select t.eq('R2: front_desk approves a charge', t.approve(t.cid('pc')), 'approved');
select t.throws('R2: a different description is refused', format($$select public.post_charge(%L, 900, 'Sauna', 'spa', %L)$$, :'f1', t.key('pc')), 'idempotency key is reserved%');
select t.ok('R2: the exact charge posts', public.post_charge(:'f1', 900, 'Spa', 'spa', t.key('pc')) is not null);
-- the runtime path: the same arguments the proposal stores are passed as the RPC parameters
insert into ctx values ('pc2', t.prop('c_front_desk', 'post_charge', jsonb_build_object('folio_id', :'f1', 'category', 'minibar', 'amount_minor', 450, 'description', 'Minibar'))::text);
select t.eq('R2: second charge approved', t.approve(t.cid('pc2')), 'approved');
select t.ok('R2: full approve then execute for post_charge', public.post_charge(:'f1', 450, 'Minibar', 'minibar', t.key('pc2')) is not null);
select t.eq('R2: and it replays', public.post_charge(:'f1', 450, 'Minibar', 'minibar', t.key('pc2'))::text, public.post_charge(:'f1', 450, 'Minibar', 'minibar', t.key('pc2'))::text);

-- ================================================================== R2. strict reserved key: inventory note
select t.as_user(t.u(5));
insert into ctx values ('n0', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'usage'))::text);
insert into ctx values ('n1', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -2, 'reason', 'usage', 'note', 'Room 101'))::text);
select t.eq('R2: stock proposal without a note approved', t.approve(t.cid('n0')), 'approved');
select t.eq('R2: stock proposal with a note approved', t.approve(t.cid('n1')), 'approved');
select t.throws('R2: a note passed for a proposal without one is refused', format($$select public.record_inventory_movement(%L, -1, 'usage', 'sneaky', null, %L)$$, :'item', t.key('n0')), 'idempotency key is reserved%');
select t.throws('R2: a different note is refused', format($$select public.record_inventory_movement(%L, -2, 'usage', 'Room 102', null, %L)$$, :'item', t.key('n1')), 'idempotency key is reserved%');
select t.throws('R2: a missing note is refused when the proposal carries one', format($$select public.record_inventory_movement(%L, -2, 'usage', null, null, %L)$$, :'item', t.key('n1')), 'idempotency key is reserved%');
select t.eq('R2: no note posts for the proposal without one', (public.record_inventory_movement(:'item', -1, 'usage', null, null, t.key('n0')))->>'replayed', 'false');
select t.eq('R2: the exact note posts', (public.record_inventory_movement(:'item', -2, 'usage', 'Room 101', null, t.key('n1')))->>'replayed', 'false');
select t.q_eq('R2: the stored note is the approved one', $$select note from public.inventory_movements where idempotency_key = 'hotel-proposal:' || (select v from ctx where k = 'n1')$$, 'Room 101');
rollback;
