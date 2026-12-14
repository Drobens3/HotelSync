-- Phase 10 review fixes (migration 20261220000003): argument-aware approvers (L1), reserved idempotency key prefix (L2),
-- stronger card detection (L3) and card-like text in proposals (L4). The whole file runs in a rolled-back transaction.
begin;
\i _helpers.sql
select t.set_signing_secret();
\i _fixture_ops.sql

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function t.sha(p_id uuid) returns text language sql security definer as $$ select args_sha256 from public.hotel_agent_proposals where id = p_id $$;
create function t.prop(p_conv text, p_tool text, p_args jsonb) returns uuid language sql as $$
  select ((public.create_hotel_proposal((select v::uuid from ctx where k = p_conv), p_tool, p_args, 'test proposal'))->>'id')::uuid $$;
-- approve with the proposal's own hash; returns the new status
create function t.approve(p_id uuid) returns text language sql as $$
  select (public.approve_hotel_proposal(p_id, t.sha(p_id)))->>'status' $$;
create function t.can(p_id uuid) returns boolean language sql security definer as $$
  select private.can_approve_hotel_proposal(p.organization_id, p.tool, p.args) from public.hotel_agent_proposals p where p.id = p_id $$;

-- conversations for every role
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

-- ================================================================== L3. card number detection (function)
select t.as_admin();
select t.ok('plain 16 digits are refused', private.looks_like_card_number('4111111111111111'));
select t.ok('spaces', private.looks_like_card_number('4111 1111 1111 1111'));
select t.ok('double spaces', private.looks_like_card_number('4111  1111  1111  1111'));
select t.ok('dots', private.looks_like_card_number('4111.1111.1111.1111'));
select t.ok('slashes', private.looks_like_card_number('4111/1111/1111/1111'));
select t.ok('dashes', private.looks_like_card_number('4111-1111-1111-1111'));
select t.ok('underscores', private.looks_like_card_number('4111_1111_1111_1111'));
select t.ok('commas', private.looks_like_card_number('4111, 1111, 1111, 1111'));
select t.ok('mixed separators inside a sentence', private.looks_like_card_number('pays with 4111 - 1111 / 1111 . 1111 today'));
select t.ok('a 15 digit Luhn-valid number (Amex test number) is refused', private.looks_like_card_number('3782 822463 10005'));
select t.ok('a 14 digit Luhn-valid number (Diners test number) is refused', private.looks_like_card_number('3056 930902 5904'));
select t.ok('a 19 digit number is refused', private.looks_like_card_number('6304 0000 0000 0000 000'));
select t.ok('20 digits are refused', private.looks_like_card_number('41111111111111111111'));
select t.ok('cvv 123', private.looks_like_card_number('cvv 123'));
select t.ok('CVC: 1234', private.looks_like_card_number('CVC: 1234'));
select t.ok('cvv2=987', private.looks_like_card_number('cvv2=987'));
select t.ok('security code is 987', private.looks_like_card_number('the security code is 987'));
select t.ok('card verification value 4821', private.looks_like_card_number('card verification value 4821'));
select t.ok('phone +1 555 123 4567 is accepted', not private.looks_like_card_number('+1 555 123 4567'));
select t.ok('phone +44 20 7946 0958 is accepted', not private.looks_like_card_number('+44 20 7946 0958'));
select t.ok('phone with extension is accepted', not private.looks_like_card_number('(555) 123-4567 ext 12'));
select t.ok('a 13 digit phone number that fails Luhn is accepted', not private.looks_like_card_number('+86 138 0013 8000'));
select t.ok('15 digit E.164 phone that fails Luhn is accepted', not private.looks_like_card_number('+49 1512 3456789'));
select t.ok('a date is accepted', not private.looks_like_card_number('2026-12-14'));
select t.ok('a time range is accepted', not private.looks_like_card_number('08:00-16:00'));
select t.ok('an ISO timestamp with milliseconds is accepted', not private.looks_like_card_number('2026-12-14T08:00:00.123Z'));
select t.ok('an ISO timestamp with a space and offset is accepted', not private.looks_like_card_number('2026-12-14 08:00:00+00:00'));
select t.ok('a UUID is accepted', not private.looks_like_card_number('f47ac10b-58cc-4372-a567-0e02b2c3d479'));
select t.ok('an all-digit test UUID is accepted', not private.looks_like_card_number('00000000-0000-0000-0000-000000000900'));
select t.ok('a confirmation code is accepted', not private.looks_like_card_number('confirmation HS-20261214-0042'));
select t.ok('room numbers separated by words are accepted', not private.looks_like_card_number('Room 101 towels 200 sheets 300 pillows 40'));
select t.ok('a money amount is accepted', not private.looks_like_card_number('Total 1,250.00 USD, deposit 500.00'));
select t.ok('the word security alone is accepted', not private.looks_like_card_number('security guard on duty from 22:00'));
select t.ok('null is accepted', not private.looks_like_card_number(null));
select t.ok('luhn: valid and invalid', private.luhn_valid('4111111111111111') and not private.luhn_valid('4111111111111112'));

-- ... and through real RPCs
select t.as_user(t.u(2));
select t.mkres(0, 2) as r1 \gset
select public.check_in(:'r1', t.u(120)) as f1 \gset
select t.throws('post_charge: dotted card number', format($$select public.post_charge(%L, 100, 'Card 4111.1111.1111.1111', 'other')$$, :'f1'), 'text fields must not contain card numbers');
select t.throws('post_charge: slashed card number', format($$select public.post_charge(%L, 100, 'Card 4111/1111/1111/1111', 'other')$$, :'f1'), 'text fields must not contain card numbers');
select t.throws('post_charge: double-spaced card number', format($$select public.post_charge(%L, 100, 'Card 4111  1111  1111  1111', 'other')$$, :'f1'), 'text fields must not contain card numbers');
select t.throws('post_charge: cvv', format($$select public.post_charge(%L, 100, 'paid cvv 123', 'other')$$, :'f1'), 'text fields must not contain card numbers');
select t.throws('record_payment: card number in the reference', format($$select public.record_payment(%L, 100, 'card_external', '4111.1111.1111.1111')$$, :'f1'), 'text fields must not contain card numbers');
select t.ok('post_charge: a phone number and a timestamp are accepted', public.post_charge(:'f1', 100, 'Call +1 555 123 4567 at 2026-12-14 08:00:00', 'other') is not null);
select t.throws('create_work_order: cvv in the description', $$select public.create_work_order(t.u(101), null, 'Broken lock', 'guest said security code 4821', 'other', 'low')$$, 'text fields must not contain card numbers');
select t.ok('create_work_order: a phone number in the description is accepted', public.create_work_order(t.u(101), null, 'Call plumber', 'Phone +1 555 123 4567, visit 2026-12-14 08:00', 'plumbing', 'low') is not null);

-- ================================================================== L4. create_hotel_proposal refuses card-like text
select t.as_user(t.u(1));
select t.throws('proposal args with a card number are refused', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'c_owner'), 'create_work_order',
  jsonb_build_object('title', 'Pay 4111.1111.1111.1111'), 'Create a work order')$$, 'text fields must not contain card numbers');
select t.throws('proposal args with a slashed card number are refused', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'c_owner'), 'create_work_order',
  jsonb_build_object('title', 'x', 'description', '4111/1111/1111/1111'), 'Create a work order')$$, 'text fields must not contain card numbers');
select t.throws('proposal args with a cvv are refused', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'c_owner'), 'create_work_order',
  jsonb_build_object('title', 'cvv 123'), 'Create a work order')$$, 'text fields must not contain card numbers');
select t.throws('a proposal summary with a card number is refused', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'c_owner'), 'create_work_order',
  '{}'::jsonb, 'Card 4111  1111  1111  1111')$$, 'text fields must not contain card numbers');
select t.ok('a proposal with a phone number, dates, times and a uuid is accepted', public.create_hotel_proposal((select v::uuid from ctx where k = 'c_owner'), 'create_work_order',
  jsonb_build_object('title', 'Call +1 555 123 4567', 'room_id', t.u(121), 'when', '2026-12-14T08:00:00.000Z', 'at', '07:00'), 'Create work order on 2026-12-14 08:00:00') is not null);
select t.q_eq('refused proposals were not stored', $$select count(*)::text from public.hotel_agent_proposals where summary like 'Card %' or args::text like '%4111%'$$, '0');

-- ================================================================== L1. argument-aware approvers
select t.as_admin();
select t.eq('approvers_for: room out_of_order excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('update_room_status', '{"status":"out_of_order"}'), ','), 'owner,manager,front_desk');
select t.eq('approvers_for: room out_of_service excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('update_room_status', '{"status":"out_of_service"}'), ','), 'owner,manager,front_desk');
select t.eq('approvers_for: room available excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('update_room_status', '{"status":"available"}'), ','), 'owner,manager,front_desk');
select t.eq('approvers_for: room clean keeps housekeeping', array_to_string(private.hotel_tool_approvers_for('update_room_status', '{"status":"clean"}'), ','), 'owner,manager,front_desk,housekeeping');
select t.eq('approvers_for: room inspected keeps housekeeping', array_to_string(private.hotel_tool_approvers_for('update_room_status', '{"status":"inspected"}'), ','), 'owner,manager,front_desk,housekeeping');
select t.eq('approvers_for: room without a status excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('update_room_status', '{}'), ','), 'owner,manager,front_desk');
select t.eq('approvers_for: stock usage keeps housekeeping', array_to_string(private.hotel_tool_approvers_for('record_inventory_movement', '{"reason":"usage"}'), ','), 'owner,manager,housekeeping');
select t.eq('approvers_for: stock receipt excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('record_inventory_movement', '{"reason":"receipt"}'), ','), 'owner,manager');
select t.eq('approvers_for: stock waste excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('record_inventory_movement', '{"reason":"waste"}'), ','), 'owner,manager');
select t.eq('approvers_for: stock count excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('record_inventory_movement', '{"reason":"count"}'), ','), 'owner,manager');
select t.eq('approvers_for: stock adjustment excludes housekeeping', array_to_string(private.hotel_tool_approvers_for('record_inventory_movement', '{"reason":"adjustment"}'), ','), 'owner,manager');
select t.eq('approvers_for: other tools keep their map', array_to_string(private.hotel_tool_approvers_for('record_payment', '{}'), ','), 'owner,manager,accountant');
select t.eq('approvers_for: an unknown tool has no approver', array_to_string(private.hotel_tool_approvers_for('adjust_folio', '{}'), ','), '');

-- rooms: 121 dirty, 122 clean, 123 available (admin sets the state directly)
update public.rooms set status = 'dirty' where id = t.u(121);
update public.rooms set status = 'clean' where id = t.u(122);

-- room status proposals
select t.as_user(t.u(4));
insert into ctx values ('rs_ooo', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'out_of_order', 'reason', 'Cracked window'))::text);
insert into ctx values ('rs_oos', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'out_of_service', 'reason', 'Cracked window'))::text);
insert into ctx values ('rs_avail', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'available'))::text);
insert into ctx values ('rs_clean_ok', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'clean'))::text);
insert into ctx values ('rs_clean_wrongrow', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(123), 'status', 'clean'))::text);
insert into ctx values ('rs_insp_ok', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(122), 'status', 'inspected'))::text);
insert into ctx values ('rs_insp_wrongrow', t.prop('c_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'inspected'))::text);
select t.ok('housekeeping cannot approve out_of_order (can_approve)', not t.can((select v::uuid from ctx where k = 'rs_ooo')));
select t.throws('housekeeping cannot approve out_of_order (approve)', $$select t.approve((select v::uuid from ctx where k = 'rs_ooo'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve out_of_service', $$select t.approve((select v::uuid from ctx where k = 'rs_oos'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve available', $$select t.approve((select v::uuid from ctx where k = 'rs_avail'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve clean for a room that is not dirty', $$select t.approve((select v::uuid from ctx where k = 'rs_clean_wrongrow'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve inspected for a room that is not clean', $$select t.approve((select v::uuid from ctx where k = 'rs_insp_wrongrow'))$$, 'insufficient privileges');
select t.q_eq('refused approvals left the proposals pending', $$select count(*)::text from public.hotel_agent_proposals where id in (select v::uuid from ctx where k in ('rs_ooo','rs_oos','rs_avail','rs_clean_wrongrow','rs_insp_wrongrow')) and status = 'pending'$$, '5');
select t.eq('housekeeping can approve dirty to clean', t.approve((select v::uuid from ctx where k = 'rs_clean_ok')), 'approved');
select t.eq('housekeeping can approve clean to inspected', t.approve((select v::uuid from ctx where k = 'rs_insp_ok')), 'approved');
select t.as_user(t.u(2));
select t.ok('front_desk can approve out_of_order (the RPC allows it with a reason)', t.can((select v::uuid from ctx where k = 'rs_ooo')));
select t.as_user(t.u(5));
select t.eq('manager can approve out_of_order', t.approve((select v::uuid from ctx where k = 'rs_ooo')), 'approved');
select t.as_user(t.u(1));
select t.eq('owner can approve out_of_service', t.approve((select v::uuid from ctx where k = 'rs_oos')), 'approved');
select t.as_user(t.u(6));
select t.throws('accountant still cannot approve room status', $$select t.approve((select v::uuid from ctx where k = 'rs_avail'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer still cannot approve room status', $$select t.approve((select v::uuid from ctx where k = 'rs_avail'))$$, 'insufficient privileges');

-- stock movement proposals
select t.as_user(t.u(5));
select public.create_inventory_item(t.u(101), 'TWL-43', 'Bath towel', 'each', 'linen', 20, 100) as item \gset
select public.record_inventory_movement(:'item', 50, 'receipt') as r0 \gset
select t.as_user(t.u(4));
insert into ctx values ('iv_receipt', t.prop('c_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', 5, 'reason', 'receipt'))::text);
insert into ctx values ('iv_waste', t.prop('c_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'waste'))::text);
insert into ctx values ('iv_count', t.prop('c_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -3, 'reason', 'count'))::text);
insert into ctx values ('iv_adj', t.prop('c_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', 3, 'reason', 'adjustment'))::text);
insert into ctx values ('iv_usage', t.prop('c_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -4, 'reason', 'usage'))::text);
select t.throws('housekeeping cannot approve a receipt', $$select t.approve((select v::uuid from ctx where k = 'iv_receipt'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve waste', $$select t.approve((select v::uuid from ctx where k = 'iv_waste'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve a count', $$select t.approve((select v::uuid from ctx where k = 'iv_count'))$$, 'insufficient privileges');
select t.throws('housekeeping cannot approve an adjustment', $$select t.approve((select v::uuid from ctx where k = 'iv_adj'))$$, 'insufficient privileges');
select t.eq('housekeeping can approve usage', t.approve((select v::uuid from ctx where k = 'iv_usage')), 'approved');
select t.as_user(t.u(2));
select t.throws('front_desk cannot approve any stock movement', $$select t.approve((select v::uuid from ctx where k = 'iv_receipt'))$$, 'insufficient privileges');
select t.as_user(t.u(5));
select t.eq('manager can approve a receipt', t.approve((select v::uuid from ctx where k = 'iv_receipt')), 'approved');
select t.eq('manager can approve a count', t.approve((select v::uuid from ctx where k = 'iv_count')), 'approved');
select t.as_user(t.u(1));
select t.eq('owner can approve waste', t.approve((select v::uuid from ctx where k = 'iv_waste')), 'approved');
select t.eq('owner can approve an adjustment', t.approve((select v::uuid from ctx where k = 'iv_adj')), 'approved');

-- work order status proposals: front_desk and housekeeping only for orders they reported or hold
select t.as_user(t.u(2));
select public.create_work_order(t.u(101), t.u(122), 'Loose handle', null, 'furniture', 'low') as wo_fd \gset
select t.as_user(t.u(1));
select public.create_work_order(t.u(101), t.u(122), 'Leaking tap', null, 'plumbing', 'normal') as wo_owner \gset
select public.create_work_order(t.u(101), t.u(123), 'Broken lamp', null, 'electrical', 'low') as wo_hk \gset
select t.as_user(t.u(5));
select public.assign_work_order(:'wo_hk', t.u(4));
select t.as_user(t.u(1));
insert into ctx values ('wo_fd_own', t.prop('c_owner', 'update_work_order_status', jsonb_build_object('work_order_id', :'wo_fd', 'status', 'in_progress'))::text);
insert into ctx values ('wo_other', t.prop('c_owner', 'update_work_order_status', jsonb_build_object('work_order_id', :'wo_owner', 'status', 'in_progress'))::text);
insert into ctx values ('wo_hk_assigned', t.prop('c_owner', 'update_work_order_status', jsonb_build_object('work_order_id', :'wo_hk', 'status', 'in_progress'))::text);
insert into ctx values ('wo_bad_id', t.prop('c_owner', 'update_work_order_status', jsonb_build_object('work_order_id', 'not-a-uuid', 'status', 'in_progress'))::text);
select t.as_user(t.u(2));
select t.throws('front_desk cannot approve a status change of an order it did not report', $$select t.approve((select v::uuid from ctx where k = 'wo_other'))$$, 'insufficient privileges');
select t.throws('front_desk cannot approve a status change of an order assigned to housekeeping', $$select t.approve((select v::uuid from ctx where k = 'wo_hk_assigned'))$$, 'insufficient privileges');
select t.throws('front_desk cannot approve a proposal whose work order id is garbage', $$select t.approve((select v::uuid from ctx where k = 'wo_bad_id'))$$, 'insufficient privileges');
select t.eq('front_desk can approve the order it reported', t.approve((select v::uuid from ctx where k = 'wo_fd_own')), 'approved');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot approve a status change of an order it neither reported nor holds', $$select t.approve((select v::uuid from ctx where k = 'wo_other'))$$, 'insufficient privileges');
select t.eq('housekeeping can approve the order assigned to it', t.approve((select v::uuid from ctx where k = 'wo_hk_assigned')), 'approved');
select t.as_user(t.u(5));
select t.eq('manager can approve any work order status change', t.approve((select v::uuid from ctx where k = 'wo_other')), 'approved');
select t.as_user(t.u(1));
select t.ok('owner can approve a garbage id too (the RPC then says work order not found)', t.can((select v::uuid from ctx where k = 'wo_bad_id')));
select t.as_user(t.u(7));
select t.throws('cross-tenant: org B owner cannot approve org A proposals', $$select t.approve((select v::uuid from ctx where k = 'wo_other'))$$, 'proposal not found');

-- ================================================================== L2. the key prefix hotel-proposal: is reserved
select t.as_user(t.u(5));
select t.throws('a random hotel-proposal key is refused for stock', format($$select public.record_inventory_movement(%L, -1, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || gen_random_uuid()), 'idempotency key is reserved%');
select t.throws('the prefix in upper case is refused', format($$select public.record_inventory_movement(%L, -1, 'usage', null, null, %L)$$, :'item', 'HOTEL-PROPOSAL:' || gen_random_uuid()), 'idempotency key is reserved%');
select t.throws('a malformed id after the prefix is refused', format($$select public.record_inventory_movement(%L, -1, 'usage', null, null, 'hotel-proposal:abc')$$, :'item'), 'idempotency key is reserved%');
select t.throws('a bare prefix is refused', format($$select public.record_inventory_movement(%L, -1, 'usage', null, null, 'hotel-proposal:')$$, :'item'), 'idempotency key is reserved%');
select t.ok('other keys are unaffected', (public.record_inventory_movement(:'item', -1, 'usage', null, null, 'my-own-key-1'))->>'replayed' = 'false');

-- a pending proposal id is known to everyone who can see it, so claiming it early must fail
select t.as_user(t.u(5));
insert into ctx values ('pv', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -2, 'reason', 'usage'))::text);
select t.throws('pre-claiming a PENDING proposal key is refused', format($$select public.record_inventory_movement(%L, -2, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv')), 'idempotency key is reserved%');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot pre-claim the pending key of another user', format($$select public.record_inventory_movement(%L, -2, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv')), 'idempotency key is reserved%');
select t.as_user(t.u(5));
select t.eq('manager approves it', t.approve((select v::uuid from ctx where k = 'pv')), 'approved');
select t.as_user(t.u(1));
select t.throws('another user (owner) cannot use the approved key (not the approver)', format($$select public.record_inventory_movement(%L, -2, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv')), 'idempotency key is reserved%');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot use the approved key either', format($$select public.record_inventory_movement(%L, -2, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv')), 'idempotency key is reserved%');
select t.as_user(t.u(5));
select t.throws('the approver cannot use the key for different arguments (delta)', format($$select public.record_inventory_movement(%L, -3, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv')), 'idempotency key is reserved%');
select t.throws('nor for another reason', format($$select public.record_inventory_movement(%L, -2, 'waste', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv')), 'idempotency key is reserved%');
select t.eq('the approver executes the approved arguments', (public.record_inventory_movement(:'item', -2, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'pv')))->>'replayed', 'false');
select t.eq('the same call again is a replay', (public.record_inventory_movement(:'item', -2, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'pv')))->>'replayed', 'true');
select t.ok('the result can be recorded', (public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'pv'), 'executed', '{"ok":true}'))->>'status' = 'executed');
select t.eq('an executed proposal key still replays for the approver', (public.record_inventory_movement(:'item', -2, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'pv')))->>'replayed', 'true');
-- a rejected proposal never unlocks its key
select t.as_user(t.u(5));
insert into ctx values ('pv_rej', t.prop('c_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -1, 'reason', 'usage'))::text);
select public.reject_hotel_proposal((select v::uuid from ctx where k = 'pv_rej')) as rej \gset
select t.throws('a rejected proposal key is refused', format($$select public.record_inventory_movement(%L, -1, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv_rej')), 'idempotency key is reserved%');
-- the key of a proposal for another tool cannot be used for stock
insert into ctx values ('pv_other', t.prop('c_manager', 'create_shift', jsonb_build_object('staff_user_id', t.u(4), 'department', 'housekeeping', 'shift_date', t.d(3), 'starts_at', '07:00', 'ends_at', '15:00'))::text);
select t.eq('manager approves the shift proposal', t.approve((select v::uuid from ctx where k = 'pv_other')), 'approved');
select t.throws('an approved proposal of another tool cannot be used as a stock key', format($$select public.record_inventory_movement(%L, -1, 'usage', null, null, %L)$$, :'item', 'hotel-proposal:' || (select v from ctx where k = 'pv_other')), 'idempotency key is reserved%');

-- folio postings
select t.as_user(t.u(2));
select t.throws('post_charge: a random hotel-proposal key is refused', format($$select public.post_charge(%L, 500, 'Spa', 'spa', %L)$$, :'f1', 'hotel-proposal:' || gen_random_uuid()), 'idempotency key is reserved%');
select t.throws('record_payment: a random hotel-proposal key is refused', format($$select public.record_payment(%L, 500, 'cash', null, %L)$$, :'f1', 'hotel-proposal:' || gen_random_uuid()), 'idempotency key is reserved%');
insert into ctx values ('pc', t.prop('c_front_desk', 'post_charge', jsonb_build_object('folio_id', :'f1', 'category', 'spa', 'amount_minor', 1250, 'description', 'Spa'))::text);
select t.throws('post_charge: a pending proposal key cannot be pre-claimed', format($$select public.post_charge(%L, 1250, 'Spa', 'spa', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pc')), 'idempotency key is reserved%');
select t.eq('front_desk approves its post_charge proposal', t.approve((select v::uuid from ctx where k = 'pc')), 'approved');
select t.throws('post_charge: approved key with another amount is refused', format($$select public.post_charge(%L, 1251, 'Spa', 'spa', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pc')), 'idempotency key is reserved%');
select t.throws('post_charge: approved key with another category is refused', format($$select public.post_charge(%L, 1250, 'Spa', 'minibar', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pc')), 'idempotency key is reserved%');
select t.as_user(t.u(1));
select t.throws('post_charge: the owner cannot use front_desk''s approved key', format($$select public.post_charge(%L, 1250, 'Spa', 'spa', %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pc')), 'idempotency key is reserved%');
select t.as_user(t.u(2));
select public.post_charge(:'f1', 1250, 'Spa', 'spa', 'hotel-proposal:' || (select v from ctx where k = 'pc')) as e_pc \gset
select t.ok('post_charge: the approver posts the approved charge', :'e_pc' is not null);
select t.eq('post_charge: replay returns the same entry', public.post_charge(:'f1', 1250, 'Spa', 'spa', 'hotel-proposal:' || (select v from ctx where k = 'pc'))::text, :'e_pc');
select t.q_eq('post_charge: exactly one entry carries the key', format($$select count(*)::text from public.folio_entries where idempotency_key = %L$$, 'hotel-proposal:' || (select v from ctx where k = 'pc')), '1');

select t.as_user(t.u(6));
insert into ctx values ('pp', t.prop('c_accountant', 'record_payment', jsonb_build_object('folio_id', :'f1', 'amount_minor', 700, 'method', 'cash'))::text);
select t.eq('accountant approves its record_payment proposal', t.approve((select v::uuid from ctx where k = 'pp')), 'approved');
select t.as_user(t.u(2));
select t.throws('record_payment: front_desk cannot use the accountant''s approved key', format($$select public.record_payment(%L, 700, 'cash', null, %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pp')), 'idempotency key is reserved%');
select t.as_user(t.u(6));
select t.throws('record_payment: another method is refused', format($$select public.record_payment(%L, 700, 'bank_transfer', null, %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pp')), 'idempotency key is reserved%');
select t.ok('record_payment: the approver records the approved payment', public.record_payment(:'f1', 700, 'cash', null, 'hotel-proposal:' || (select v from ctx where k = 'pp')) is not null);
select t.as_user(t.u(5));
select t.throws('refund: the prefix is refused (no proposal can ever match)', format($$select public.record_refund(%L, 100, 'cash', 'Goodwill refund', null, %L)$$, :'f1', 'hotel-proposal:' || (select v from ctx where k = 'pp')), 'idempotency key is reserved%');
select t.throws('adjustment: the prefix is refused', format($$select public.adjust_folio(%L, 100, 'Correction', %L)$$, :'f1', 'hotel-proposal:' || gen_random_uuid()), 'idempotency key is reserved%');
select t.ok('refund and adjustment with ordinary keys still work', public.record_refund(:'f1', 100, 'cash', 'Goodwill refund', null, 'refund-key-1') is not null and public.adjust_folio(:'f1', 100, 'Correction', 'adjust-key-1') is not null);
rollback;
