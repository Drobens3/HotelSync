-- Phase 10 re-review fixes (migration 20261220000004): canonical lower-case UUIDs (F1), card text in escaped JSON (F2),
-- who may reject a proposal (F3), no client EXECUTE on the approver helpers (I-b) and the reserved key matching (I-c).
-- The whole file runs in a rolled-back transaction.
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
create function t.status(p_id uuid) returns text language sql security definer as $$ select status from public.hotel_agent_proposals where id = p_id $$;
create function t.cid(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select t.as_user(t.u(1));
insert into ctx values ('c_owner', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(5));
insert into ctx values ('c_manager', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(2));
insert into ctx values ('c_front_desk', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(4));
insert into ctx values ('c_housekeeping', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(6));
insert into ctx values ('c_accountant', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'billing')::text);

-- fixtures: an inventory item, a checked-in folio, work orders
select t.as_user(t.u(5));
select public.create_inventory_item(t.u(101), 'TWL-44', 'Bath towel', 'each', 'linen', 20, 100) as item \gset
select public.record_inventory_movement(:'item', 50, 'receipt') as r0 \gset
select t.as_user(t.u(2));
select t.mkres(0, 2) as r1 \gset
select public.check_in(:'r1', t.u(120)) as f1 \gset
select public.create_work_order(t.u(101), t.u(122), 'Loose handle', null, 'furniture', 'low') as wo_fd \gset
select t.as_user(t.u(1));
select public.create_work_order(t.u(101), t.u(122), 'Leaking tap', null, 'plumbing', 'normal') as wo_owner \gset

-- ================================================================== F1. upper-case UUIDs
select t.as_user(t.u(5));
select t.throws('F1: an upper-case UUID in proposal arguments is refused', format($$select public.create_hotel_proposal(%L, 'record_inventory_movement',
  jsonb_build_object('item_id', upper(%L), 'delta', -1, 'reason', 'usage'), 'Use one towel')$$, t.cid('c_manager'), :'item'), 'ids must be lower-case UUIDs');
select t.throws('F1: an upper-case folio id is refused', format($$select public.create_hotel_proposal(%L, 'post_charge',
  jsonb_build_object('folio_id', upper(%L), 'category', 'spa', 'amount_minor', 100, 'description', 'Spa'), 'Charge spa')$$, t.cid('c_manager'), :'f1'), 'ids must be lower-case UUIDs');
select t.q_eq('F1: nothing was stored for them', $$select count(*)::text from public.hotel_agent_proposals where args::text ~* 'TWL|[A-F]{4}'$$, '0');
-- the canonical spelling (what validateToolInput now produces) is accepted, approved and executed with the key
insert into ctx values ('lc', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -2, 'reason', 'usage'))::text);
select t.eq('F1: the lower-case proposal is approved', t.approve(t.cid('lc')), 'approved');
select t.eq('F1: and executes with its reserved key', (public.record_inventory_movement(:'item', -2, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'lc')))->>'replayed', 'false');
select t.throws('F1: an upper-case id after the key prefix is not accepted as another spelling', format($$select public.record_inventory_movement(%L, -2, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || upper((select v from ctx where k = 'lc'))), 'idempotency key is reserved%');

-- ================================================================== F2. card numbers hidden by newline, tab or carriage return
select t.as_admin();
select t.ok('F2: looks_like: newline separators', private.looks_like_card_number(E'4111\n1111\n1111\n1111'));
select t.ok('F2: looks_like: tab separators', private.looks_like_card_number(E'4111\t1111\t1111\t1111'));
select t.ok('F2: looks_like: carriage return and newline', private.looks_like_card_number(E'4111\r\n1111\r\n1111\r\n1111'));
select t.ok('F2: looks_like: a letter prefix and newlines (the reviewed case)', private.looks_like_card_number(E'E4111\n1111\n1111\n1111'));
select t.ok('F2: jsonb walk: the escaped newline case', private.jsonb_has_card_text(jsonb_build_object('title', E'E4111\n1111\n1111\n1111')));
select t.ok('F2: jsonb walk: tab', private.jsonb_has_card_text(jsonb_build_object('title', E'4111\t1111\t1111\t1111')));
select t.ok('F2: jsonb walk: nested object', private.jsonb_has_card_text('{"a":{"b":["x",{"c":"4111 1111 1111 1111"}]}}'::jsonb));
select t.ok('F2: jsonb walk: an object key', private.jsonb_has_card_text(jsonb_build_object(E'4111\n1111\n1111\n1111', 'x')));
select t.ok('F2: jsonb walk: a cvv in a value', private.jsonb_has_card_text('{"note":"cvv 123"}'::jsonb));
select t.ok('F2: jsonb walk: clean document (a 12-digit number is fine; 13 to 19 digits are refused since 0005)', not private.jsonb_has_card_text(jsonb_build_object('title', E'Call +1 555 123 4567\nroom 101', 'n', 123456789012, 'ok', true, 'list', jsonb_build_array('a', 2, null), 'id', 'f47ac10b-58cc-4372-a567-0e02b2c3d479')));
select t.ok('F2: jsonb walk: scalars and null', not private.jsonb_has_card_text('"hello"'::jsonb) and not private.jsonb_has_card_text('null'::jsonb) and not private.jsonb_has_card_text('[]'::jsonb));
select t.as_user(t.u(1));
select t.throws('F2: create_hotel_proposal refuses newline-separated digits', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  jsonb_build_object('title', E'E4111\n1111\n1111\n1111'), 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('F2: tab-separated digits', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  jsonb_build_object('title', 'x', 'description', E'4111\t1111\t1111\t1111'), 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('F2: carriage-return separated digits', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  jsonb_build_object('title', E'4111\r\n1111\r\n1111\r\n1111'), 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('F2: a card number in a key', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  jsonb_build_object(E'4111\n1111\n1111\n1111', 'x'), 'Create a work order')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.throws('F2: a summary with newline digits', format($$select public.create_hotel_proposal(%L, 'create_work_order',
  '{}'::jsonb, E'4111\n1111\n1111\n1111')$$, t.cid('c_owner')), 'text fields must not contain card numbers');
select t.ok('F2: a multi-line proposal without a card is accepted', public.create_hotel_proposal(t.cid('c_owner'), 'create_work_order',
  jsonb_build_object('title', E'Line one\nCall +1 555 123 4567\n\troom 101'), 'Create a work order') is not null);
select t.q_eq('F2: refused proposals were not stored', $$select count(*)::text from public.hotel_agent_proposals where args::text like '%4111%'$$, '0');

-- ================================================================== F3. who may reject
-- proposals created by the owner (c_owner), the manager or the accountant; others try to reject them
select t.as_user(t.u(1));
insert into ctx values ('oo', t.prop('c_owner', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'out_of_order', 'reason', 'Cracked window'))::text);
insert into ctx values ('wo_other', t.prop('c_owner', 'update_work_order_status', jsonb_build_object('work_order_id', :'wo_owner', 'status', 'in_progress'))::text);
insert into ctx values ('wo_fd_own', t.prop('c_owner', 'update_work_order_status', jsonb_build_object('work_order_id', :'wo_fd', 'status', 'in_progress'))::text);
insert into ctx values ('us', t.prop('c_owner', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'usage'))::text);
select t.as_user(t.u(5));
insert into ctx values ('rc', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', 5, 'reason', 'receipt'))::text);
insert into ctx values ('rc2', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', 6, 'reason', 'receipt'))::text);
insert into ctx values ('oo2', t.prop('c_manager', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'out_of_service', 'reason', 'Cracked window'))::text);

select t.as_user(t.u(4));
select t.throws('F3: housekeeping cannot reject a receipt it cannot approve', $$select public.reject_hotel_proposal(t.cid('rc'))$$, 'insufficient privileges');
select t.throws('F3: housekeeping cannot reject an out_of_order proposal', $$select public.reject_hotel_proposal(t.cid('oo'))$$, 'insufficient privileges');
select t.throws('F3: housekeeping cannot reject out_of_service either', $$select public.reject_hotel_proposal(t.cid('oo2'))$$, 'insufficient privileges');
select t.throws('F3: housekeeping cannot reject a work order status change that is not its own', $$select public.reject_hotel_proposal(t.cid('wo_other'))$$, 'insufficient privileges');
select t.eq('F3: housekeeping can reject a stock usage proposal it could approve', (public.reject_hotel_proposal(t.cid('us')))->>'status', 'rejected');
select t.as_user(t.u(2));
select t.throws('F3: front_desk cannot reject a work order status proposal that is not its own', $$select public.reject_hotel_proposal(t.cid('wo_other'))$$, 'insufficient privileges');
select t.throws('F3: front_desk cannot reject a stock receipt', $$select public.reject_hotel_proposal(t.cid('rc'))$$, 'insufficient privileges');
select t.ok('F3: front_desk can reject an out_of_order proposal (it can approve it)', (public.reject_hotel_proposal(t.cid('oo2')))->>'status' = 'rejected');
select t.eq('F3: front_desk can reject the work order proposal for the order it reported', (public.reject_hotel_proposal(t.cid('wo_fd_own')))->>'status', 'rejected');
select t.as_user(t.u(6));
select t.throws('F3: accountant cannot reject a stock receipt', $$select public.reject_hotel_proposal(t.cid('rc'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('F3: viewer cannot reject anything', $$select public.reject_hotel_proposal(t.cid('rc'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('F3: cross-tenant owner cannot reject', $$select public.reject_hotel_proposal(t.cid('rc'))$$, 'proposal not found');
select t.as_admin();
select t.q_eq('F3: refused rejections left the proposals pending', $$select count(*)::text from public.hotel_agent_proposals where id in (select v::uuid from ctx where k in ('rc','oo','wo_other')) and status = 'pending'$$, '3');
-- creator, manager, owner can still reject
select t.as_user(t.u(5));
select t.eq('F3: the creator (manager) can reject its own receipt', (public.reject_hotel_proposal(t.cid('rc')))->>'status', 'rejected');
select t.eq('F3: a manager can reject an owner proposal', (public.reject_hotel_proposal(t.cid('oo')))->>'status', 'rejected');
select t.as_user(t.u(1));
select t.eq('F3: an owner can reject a manager proposal', (public.reject_hotel_proposal(t.cid('rc2')))->>'status', 'rejected');
select t.eq('F3: the creator (owner) can reject its own work order proposal', (public.reject_hotel_proposal(t.cid('wo_other')))->>'status', 'rejected');
-- creator may reject even a proposal it cannot approve
select t.as_user(t.u(4));
insert into ctx values ('hk_own', t.prop('c_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'usage'))::text);
insert into ctx values ('hk_own_oo', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'out_of_order', 'reason', 'Cracked window'))::text);
select t.eq('F3: housekeeping (creator) can reject its own out_of_order proposal', (public.reject_hotel_proposal(t.cid('hk_own_oo')))->>'status', 'rejected');
select t.eq('F3: a rejected proposal is not pending any more', t.status(t.cid('hk_own_oo')), 'rejected');
select t.throws('F3: rejecting twice is refused', $$select public.reject_hotel_proposal(t.cid('hk_own_oo'))$$, 'proposal is not pending');

-- ================================================================== I-b. no client EXECUTE on the approver helpers
select t.as_admin();
select t.ok('I-b: authenticated cannot execute can_approve_hotel_proposal', not has_function_privilege('authenticated', 'private.can_approve_hotel_proposal(uuid, text, jsonb)', 'execute'));
select t.ok('I-b: authenticated cannot execute hotel_tool_approvers_for', not has_function_privilege('authenticated', 'private.hotel_tool_approvers_for(text, jsonb)', 'execute'));
select t.ok('I-b: anon cannot either', not has_function_privilege('anon', 'private.can_approve_hotel_proposal(uuid, text, jsonb)', 'execute') and not has_function_privilege('anon', 'private.hotel_tool_approvers_for(text, jsonb)', 'execute'));
select t.ok('I-b: the new helpers are not client-callable', not has_function_privilege('authenticated', 'private.jsonb_has_card_text(jsonb)', 'execute') and not has_function_privilege('authenticated', 'private.uuid_pattern()', 'execute'));
select t.as_user(t.u(5));
select t.throws('I-b: calling the helper as a user is refused', $$select private.can_approve_hotel_proposal(t.u(100), 'create_shift', '{}'::jsonb)$$, 'permission denied%');
select t.eq('I-b: approval still works through the definer chain', t.approve(t.cid('hk_own')), 'approved');

-- ================================================================== I-c. the reserved key
-- stock: an approved proposal key never carries a unit cost
select t.as_user(t.u(5));
insert into ctx values ('uc', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', 4, 'reason', 'receipt'))::text);
select t.eq('I-c: manager approves the receipt', t.approve(t.cid('uc')), 'approved');
select t.throws('I-c: a unit cost under the reserved key is refused', format($$select public.record_inventory_movement(%L, 4, 'receipt', null, 250, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'uc')), 'idempotency key is reserved%');
select t.eq('I-c: without the unit cost the approved receipt posts', (public.record_inventory_movement(:'item', 4, 'receipt', null, null, 'hotel-proposal:' || (select v from ctx where k = 'uc')))->>'replayed', 'false');
select t.ok('I-c: a unit cost with an ordinary key still works', (public.record_inventory_movement(:'item', 1, 'receipt', null, 250, 'plain-key-44'))->>'replayed' = 'false');
-- folio: description and reference are compared when the proposal carries them
select t.as_user(t.u(2));
insert into ctx values ('pc', t.prop('c_front_desk', 'post_charge', jsonb_build_object('folio_id', :'f1', 'category', 'spa', 'amount_minor', 1250, 'description', 'Spa treatment'))::text);
select t.eq('I-c: front_desk approves its post_charge proposal', t.approve(t.cid('pc')), 'approved');
select t.throws('I-c: another description is refused', format($$select public.post_charge(%L, 1250, 'Spa massage', 'spa', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pc')), 'idempotency key is reserved%');
select t.throws('I-c: an empty-ish different description is refused', format($$select public.post_charge(%L, 1250, 'Spa', 'spa', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pc')), 'idempotency key is reserved%');
select public.post_charge(:'f1', 1250, '  Spa treatment ', 'spa', 'hotel-proposal:' || (select v from ctx where k = 'pc')) as e_pc \gset
select t.ok('I-c: the same description (trimmed) posts', :'e_pc' is not null);
select t.eq('I-c: and replays', public.post_charge(:'f1', 1250, 'Spa treatment', 'spa', 'hotel-proposal:' || (select v from ctx where k = 'pc'))::text, :'e_pc');
select t.as_user(t.u(6));
insert into ctx values ('pp', t.prop('c_accountant', 'record_payment', jsonb_build_object('folio_id', :'f1', 'amount_minor', 700, 'method', 'cash', 'reference', 'TERM-0001'))::text);
select t.eq('I-c: accountant approves its record_payment proposal', t.approve(t.cid('pp')), 'approved');
select t.throws('I-c: another reference is refused', format($$select public.record_payment(%L, 700, 'cash', 'TERM-0002', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pp')), 'idempotency key is reserved%');
select t.throws('I-c: a missing reference is refused when the proposal carries one', format($$select public.record_payment(%L, 700, 'cash', null, %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pp')), 'idempotency key is reserved%');
select t.ok('I-c: the same reference posts', public.record_payment(:'f1', 700, 'cash', 'TERM-0001', 'hotel-proposal:' || (select v from ctx where k = 'pp')) is not null);
rollback;
