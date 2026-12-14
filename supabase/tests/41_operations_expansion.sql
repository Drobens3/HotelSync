-- Phase 10 operations expansion: maintenance work orders, inventory, staff shifts, occupancy forecast, analytics.
-- Every count is scoped to the fixture organization (t.u(100)); the whole file runs in a rolled-back transaction.
begin;
\i _helpers.sql
\i _fixture_ops.sql

-- Forecast column reader (runs as the calling role).
create function t.fc(p_from int, p_days int, p_off int, p_col text) returns text language sql as $$
  select to_jsonb(f) ->> p_col from public.get_occupancy_forecast(t.u(101), t.d(p_from), p_days) f where f.stay_date = t.d(p_off)
$$;

-- ================================================================== 1. maintenance work orders
select t.as_user(t.u(2));
select public.create_work_order(t.u(101), t.u(121), 'Leaking tap', 'Slow drip in the bathroom', 'plumbing', 'high') as wo1 \gset
select t.as_admin();
select t.q_eq('work order stored open and normalized', format($$select status || '/' || priority || '/' || category || '/' || (reported_by = t.u(2))::text || '/' || (assigned_to is null)::text from public.maintenance_work_orders where id = %L$$, :'wo1'), 'open/high/plumbing/true/true');
select t.q_eq('create audited', format($$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'work_order.created' and entity_id = %L$$, :'wo1'), '1');

-- roles on create
select t.as_user(t.u(4));
select public.create_work_order(t.u(101), null, 'Squeaky cart wheel', null, 'furniture', 'low') as wo2 \gset
select t.ok('housekeeping can report a work order', :'wo2' is not null);
select t.throws('housekeeping cannot take a room out of order', $$select public.create_work_order(t.u(101), t.u(121), 'Cracked mirror', null, 'safety', 'high', true)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot create', $$select public.create_work_order(t.u(101), null, 'x', null, 'other', 'low')$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot create', $$select public.create_work_order(t.u(101), null, 'x', null, 'other', 'low')$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant: property not found', $$select public.create_work_order(t.u(101), null, 'x', null, 'other', 'low')$$, 'property not found');
select t.as_user(t.u(1));
select t.throws('room of another property: room not found', $$select public.create_work_order(t.u(101), t.u(220), 'x', null, 'other', 'low')$$, 'room not found');
select t.throws('empty title', $$select public.create_work_order(t.u(101), null, '   ', null, 'other', 'low')$$, 'title must be 1-120 characters');
select t.throws('title too long', format($$select public.create_work_order(t.u(101), null, %L, null, 'other', 'low')$$, repeat('a', 121)), 'title must be 1-120 characters');
select t.throws('description too long', format($$select public.create_work_order(t.u(101), null, 'ok', %L, 'other', 'low')$$, repeat('a', 2001)), 'description must be at most 2000 characters');
select t.ok('description of 2000 characters accepted', public.create_work_order(t.u(101), null, 'Long text', repeat('a', 2000), 'other', 'low') is not null);
select t.throws('invalid category', $$select public.create_work_order(t.u(101), null, 'ok', null, 'plumbing2', 'low')$$, 'invalid work order category');
select t.throws('invalid priority', $$select public.create_work_order(t.u(101), null, 'ok', null, 'other', 'critical')$$, 'invalid work order priority');
select t.throws('card number in title refused', $$select public.create_work_order(t.u(101), null, 'Pay 4111 1111 1111 1111', null, 'other', 'low')$$, 'text fields must not contain card numbers');
select t.throws('card number in description refused', $$select public.create_work_order(t.u(101), null, 'ok', 'card 4111111111111111', 'other', 'low')$$, 'text fields must not contain card numbers');
select t.throws('out of order needs a room', $$select public.create_work_order(t.u(101), null, 'ok', null, 'other', 'low', true)$$, 'a room is required to take it out of order');

-- an occupied room cannot be taken out of order
select t.as_user(t.u(2));
select t.mkres(0, 1) as rocc \gset
select public.check_in(:'rocc', t.u(120)) as focc \gset
select t.throws('occupied room refused', $$select public.create_work_order(t.u(101), t.u(120), 'Occupied attempt', null, 'hvac', 'urgent', true)$$, 'room is occupied; cannot take it out of order');
select t.as_admin();
select t.q_eq('refused order left no row', $$select count(*)::text from public.maintenance_work_orders where organization_id = t.u(100) and title = 'Occupied attempt'$$, '0');
select t.q_eq('occupied room unchanged', $$select status from public.rooms where id = t.u(120)$$, 'occupied');

-- taking a free room out of order is audited
select t.as_user(t.u(5));
select public.create_work_order(t.u(101), t.u(122), 'Broken AC unit', null, 'hvac', 'urgent', true) as wo_ooo \gset
select t.as_admin();
select t.q_eq('room is out_of_order', $$select status from public.rooms where id = t.u(122)$$, 'out_of_order');
select t.q_eq('room change audited with the work order id', format($$select (details ->> 'from') || '>' || (details ->> 'to') || '/' || ((details ->> 'work_order_id') = %L)::text from public.audit_logs where organization_id = t.u(100) and action = 'room.status_changed' and entity_id = t.u(122)$$, :'wo_ooo'), 'available>out_of_order/true');
select t.as_user(t.u(5));
select public.create_work_order(t.u(101), t.u(124), 'Second order, room already out of order', null, 'other', 'normal', true) as wo_ooo2 \gset
select t.as_admin();
select t.q_eq('room already out of order is not re-audited', $$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'room.status_changed' and entity_id = t.u(124)$$, '0');

-- assignment
select t.as_user(t.u(2));
select t.throws('front_desk cannot assign', format($$select public.assign_work_order(%L, t.u(4))$$, :'wo1'), 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant cannot assign', format($$select public.assign_work_order(%L, t.u(4))$$, :'wo1'), 'work order not found');
select t.as_user(t.u(5));
select t.throws('viewer is not an eligible assignee', format($$select public.assign_work_order(%L, t.u(3))$$, :'wo1'), 'assignee is not eligible');
select t.throws('member of another organization is not eligible', format($$select public.assign_work_order(%L, t.u(7))$$, :'wo1'), 'assignee is not eligible');
select public.assign_work_order(:'wo1', t.u(4));
select t.as_admin();
select t.q_eq('assignment stored', format($$select (assigned_to = t.u(4))::text from public.maintenance_work_orders where id = %L$$, :'wo1'), 'true');
select t.q_eq('assignment audited', format($$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'work_order.assigned' and entity_id = %L$$, :'wo1'), '1');

-- status flow and transition table
select t.as_user(t.u(2));
select t.eq('reporter (front_desk) starts the order', (public.update_work_order_status(:'wo1', 'in_progress') ->> 'status'), 'in_progress');
select t.as_user(t.u(1));
select public.create_work_order(t.u(101), null, 'Lobby light flickers', null, 'electrical', 'normal') as wo3 \gset
select t.as_user(t.u(4));
select t.throws('housekeeping: not assigned and not reporter', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'insufficient privileges');
select t.as_user(t.u(2));
select t.throws('front_desk: not assigned and not reporter', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot change status', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot change status', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant cannot change status', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'work order not found');
select t.as_user(t.u(5));
select t.throws('open -> resolved is illegal', format($$select public.update_work_order_status(%L, 'resolved')$$, :'wo3'), 'illegal work order status transition');
select t.throws('open is never a target', format($$select public.update_work_order_status(%L, 'open')$$, :'wo3'), 'invalid work order status');
select t.throws('unknown status', format($$select public.update_work_order_status(%L, 'done')$$, :'wo3'), 'invalid work order status');
select t.throws('card number in note refused', format($$select public.update_work_order_status(%L, 'in_progress', 'card 4111 1111 1111 1111')$$, :'wo3'), 'invalid note');
select t.eq('manager: open -> in_progress', (public.update_work_order_status(:'wo3', 'in_progress') ->> 'previous_status'), 'open');
select t.throws('in_progress -> in_progress is illegal', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'illegal work order status transition');
select t.throws('in_progress -> cancelled is illegal', format($$select public.update_work_order_status(%L, 'cancelled')$$, :'wo3'), 'illegal work order status transition');
select t.eq('in_progress -> on_hold', (public.update_work_order_status(:'wo3', 'on_hold', 'Waiting for parts') ->> 'status'), 'on_hold');
select t.throws('on_hold -> resolved is illegal', format($$select public.update_work_order_status(%L, 'resolved')$$, :'wo3'), 'illegal work order status transition');
select t.eq('on_hold -> in_progress', (public.update_work_order_status(:'wo3', 'in_progress') ->> 'status'), 'in_progress');
select t.eq('in_progress -> resolved', (public.update_work_order_status(:'wo3', 'resolved', 'Bulb replaced') ->> 'status'), 'resolved');
select t.throws('resolved is terminal', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo3'), 'illegal work order status transition');
select t.throws('closed order cannot be assigned', format($$select public.assign_work_order(%L, t.u(4))$$, :'wo3'), 'work order is closed');
select t.as_admin();
select t.q_eq('resolved_at and note stored', format($$select (resolved_at is not null)::text || '/' || resolution_note from public.maintenance_work_orders where id = %L$$, :'wo3'), 'true/Bulb replaced');
select t.q_eq('status changes audited (4 steps)', format($$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'work_order.status_changed' and entity_id = %L$$, :'wo3'), '4');

-- assignee resolves; no room hint when the room is in service
select t.as_user(t.u(4));
select public.update_work_order_status(:'wo1', 'resolved', 'Washer replaced') as r1 \gset
select t.ok('no hint when the room is in service', ((:'r1'::jsonb) ->> 'hint') is null);
select t.eq('hint carries the room status', (:'r1'::jsonb) ->> 'room_status', 'available');

-- hold then cancel
select t.eq('housekeeping (reporter) puts own order on hold', (public.update_work_order_status(:'wo2', 'on_hold') ->> 'status'), 'on_hold');
select t.eq('on_hold -> cancelled', (public.update_work_order_status(:'wo2', 'cancelled', 'Duplicate report') ->> 'status'), 'cancelled');
select t.as_admin();
select t.q_eq('cancelled has no resolved_at', format($$select (resolved_at is null)::text || '/' || resolution_note from public.maintenance_work_orders where id = %L$$, :'wo2'), 'true/Duplicate report');

-- resolving does not return the room to service: a hint says so, a human does it
select t.as_user(t.u(5));
select public.update_work_order_status(:'wo_ooo', 'in_progress') as _x \gset
select public.update_work_order_status(:'wo_ooo', 'resolved', 'Compressor replaced') as r2 \gset
select t.ok('hint present while the room is still out of order', ((:'r2'::jsonb) ->> 'hint') like 'Room 103 is still out of order%update_room_status%');
select t.eq('other open orders for the room are reported', (:'r2'::jsonb) ->> 'other_open_work_orders_for_room', '0');
select t.as_admin();
select t.q_eq('room still out_of_order after resolving', $$select status from public.rooms where id = t.u(122)$$, 'out_of_order');
select t.as_user(t.u(5));
select t.eq('a human returns the room to service', public.update_room_status(t.u(122), 'dirty'), 'dirty');

-- database-level guards
select t.as_admin();
select t.throws('trigger blocks resolved -> open even for admin', format($$update public.maintenance_work_orders set status = 'open', resolved_at = null where id = %L$$, :'wo1'), 'illegal work order status transition');
select t.throws('card number check on the table', $$insert into public.maintenance_work_orders (organization_id, property_id, title, category, reported_by) values (t.u(100), t.u(101), 'card 4111 1111 1111 1111', 'other', t.u(1))$$, '%work_orders_no_card_number%');
select t.throws('assignee must be an org member (FK)', format($$update public.maintenance_work_orders set assigned_to = t.u(7) where id = %L$$, :'wo2'), '%violates foreign key constraint%');

-- reads and client writes
select t.as_user(t.u(3));
select t.q_eq('viewer reads the org work orders (no guest data)', $$select count(*)::text from public.maintenance_work_orders where organization_id = t.u(100)$$, '6');
select t.as_user(t.u(4));
select t.q_eq('housekeeping reads the org work orders', $$select count(*)::text from public.maintenance_work_orders where organization_id = t.u(100)$$, '6');
select t.as_user(t.u(7));
select t.q_eq('other tenant reads 0', $$select count(*)::text from public.maintenance_work_orders where organization_id = t.u(100)$$, '0');
select t.as_user(t.u(1));
select t.throws('no client INSERT', $$insert into public.maintenance_work_orders (organization_id, property_id, title, category, reported_by) values (t.u(100), t.u(101), 'x', 'other', t.u(1))$$, 'permission denied%');
select t.throws('no client UPDATE', $$update public.maintenance_work_orders set priority = 'low'$$, 'permission denied%');
select t.throws('no client DELETE', $$delete from public.maintenance_work_orders$$, 'permission denied%');
select t.as_anon();
select t.throws('anon cannot read', $$select * from public.maintenance_work_orders$$, 'permission denied%');
select t.throws('anon cannot call create_work_order', $$select public.create_work_order(t.u(101), null, 'x', null, 'other', 'low')$$, 'permission denied%');

-- ================================================================== 2. inventory
select t.as_user(t.u(1));
select public.create_inventory_item(t.u(101), 'tp-roll', 'Toilet paper roll', 'roll', 'bathroom', 10, 50) as it1 \gset
select t.q_eq('sku normalized to upper case', format($$select sku from public.inventory_items where id = %L$$, :'it1'), 'TP-ROLL');
select t.as_user(t.u(5));
select public.create_inventory_item(t.u(101), 'SHAMP-1', 'Shampoo 30 ml', 'each', 'bathroom', 20, 100) as it2 \gset
select t.throws('duplicate sku (case-insensitive)', $$select public.create_inventory_item(t.u(101), 'Tp-Roll', 'Another', 'roll')$$, 'sku already exists for this property');
select t.throws('invalid sku', $$select public.create_inventory_item(t.u(101), 'bad sku!', 'x')$$, 'sku must be 1-40 letters, digits, dot, dash or underscore');
select t.throws('empty name', $$select public.create_inventory_item(t.u(101), 'A1', ' ')$$, 'name must be 1-120 characters');
select t.throws('par below reorder level', $$select public.create_inventory_item(t.u(101), 'A1', 'x', 'each', 'general', 10, 5)$$, 'levels must be whole numbers%');
select t.throws('negative reorder level', $$select public.create_inventory_item(t.u(101), 'A1', 'x', 'each', 'general', -1, 5)$$, 'levels must be whole numbers%');
select t.as_user(t.u(2));
select t.throws('front_desk cannot create items', $$select public.create_inventory_item(t.u(101), 'A1', 'x')$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot create items', $$select public.create_inventory_item(t.u(101), 'A1', 'x')$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant: property not found', $$select public.create_inventory_item(t.u(101), 'A1', 'x')$$, 'property not found');

-- movements: owner receipt with idempotency
select t.as_user(t.u(1));
select public.record_inventory_movement(:'it1', 40, 'receipt', 'Delivery 1', 150, 'k1') as m1 \gset
select t.eq('on hand after the receipt', (:'m1'::jsonb) ->> 'on_hand', '40');
select t.eq('not below reorder', (:'m1'::jsonb) ->> 'below_reorder', 'false');
select public.record_inventory_movement(:'it1', 40, 'receipt', 'Delivery 1', 150, 'k1') as m1b \gset
select t.eq('replay returns the original movement', (:'m1b'::jsonb) ->> 'movement_id', (:'m1'::jsonb) ->> 'movement_id');
select t.eq('replay is flagged', (:'m1b'::jsonb) ->> 'replayed', 'true');
select t.q_eq('exactly one movement stored', format($$select count(*)::text from public.inventory_movements where item_id = %L$$, :'it1'), '1');
select t.throws('same key, different quantity', format($$select public.record_inventory_movement(%L, 41, 'receipt', null, null, 'k1')$$, :'it1'), 'idempotency key was already used for a different posting');
select t.throws('same key on another item', format($$select public.record_inventory_movement(%L, 40, 'receipt', null, null, 'k1')$$, :'it2'), 'idempotency key was already used for a different posting');
select t.throws('receipt must be positive', format($$select public.record_inventory_movement(%L, -1, 'receipt')$$, :'it1'), 'quantity sign does not match the reason');
select t.throws('usage must be negative', format($$select public.record_inventory_movement(%L, 1, 'usage')$$, :'it1'), 'quantity sign does not match the reason');
select t.throws('zero quantity', format($$select public.record_inventory_movement(%L, 0, 'adjustment')$$, :'it1'), 'quantity must be a non-zero whole number up to 1000000');
select t.throws('unknown reason', format($$select public.record_inventory_movement(%L, 1, 'gift')$$, :'it1'), 'invalid inventory reason');
select t.throws('negative unit cost', format($$select public.record_inventory_movement(%L, 1, 'receipt', null, -5)$$, :'it1'), 'unit cost must be between 0 and 100000000 minor units');
select t.throws('card number in note', format($$select public.record_inventory_movement(%L, 1, 'receipt', 'x 4111 1111 1111 1111')$$, :'it1'), 'invalid note');
select t.throws('empty idempotency key', format($$select public.record_inventory_movement(%L, 1, 'receipt', null, null, '')$$, :'it1'), 'invalid idempotency key');

-- housekeeping: usage only
select t.as_user(t.u(4));
select public.record_inventory_movement(:'it1', -30, 'usage', 'Floor 3 restock') as m2 \gset
select t.eq('usage reduces stock', (:'m2'::jsonb) ->> 'on_hand', '10');
select t.eq('at the reorder level counts as below_reorder', (:'m2'::jsonb) ->> 'below_reorder', 'true');
select t.throws('usage cannot take stock below zero', format($$select public.record_inventory_movement(%L, -11, 'usage')$$, :'it1'), 'insufficient stock');
select t.throws('housekeeping cannot receive stock', format($$select public.record_inventory_movement(%L, 5, 'receipt')$$, :'it1'), 'insufficient privileges');
select t.throws('housekeeping cannot adjust', format($$select public.record_inventory_movement(%L, -1, 'adjustment')$$, :'it1'), 'insufficient privileges');
select t.throws('housekeeping cannot record waste', format($$select public.record_inventory_movement(%L, -1, 'waste')$$, :'it1'), 'insufficient privileges');
select t.throws('housekeeping cannot set a unit cost', format($$select public.record_inventory_movement(%L, -1, 'usage', null, 100)$$, :'it1'), 'insufficient privileges');
select t.as_user(t.u(2));
select t.throws('front_desk cannot record movements', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'it1'), 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot record movements', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'it1'), 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot record movements', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'it1'), 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant: item not found', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'it1'), 'inventory item not found');

-- owner/manager: waste cannot go below zero, count and adjustment can
select t.as_user(t.u(5));
select t.throws('waste cannot take stock below zero', format($$select public.record_inventory_movement(%L, -11, 'waste')$$, :'it1'), 'insufficient stock');
select t.eq('manager adjustment may go below zero', (public.record_inventory_movement(:'it1', -15, 'adjustment', 'Stock take correction') ->> 'on_hand'), '-5');
select t.eq('count correction upwards', (public.record_inventory_movement(:'it1', 10, 'count', 'Recount') ->> 'on_hand'), '5');
select t.as_admin();
select t.q_eq('movements audited', format($$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'inventory.movement_recorded' and details ->> 'item_id' = %L$$, :'it1'), '4');
select t.q_eq('stock is the sum of the ledger', format($$select sum(delta)::text from public.inventory_movements where item_id = %L$$, :'it1'), '5');
select t.q_eq('currency follows the property', format($$select currency from public.inventory_movements where item_id = %L limit 1$$, :'it1'), 'USD');

-- append-only ledger
select t.throws('UPDATE refused', $$update public.inventory_movements set delta = 1 where organization_id = t.u(100)$$, 'inventory_movements is append-only');
select t.throws('DELETE refused', $$delete from public.inventory_movements where organization_id = t.u(100)$$, 'inventory_movements is append-only');
select t.throws('TRUNCATE refused', $$truncate public.inventory_movements$$, 'inventory_movements is append-only');
select t.throws('zero delta violates the table check', format($$insert into public.inventory_movements (organization_id, property_id, item_id, delta, reason, currency) values (t.u(100), t.u(101), %L, 0, 'count', 'USD')$$, :'it1'), '%inventory_movements_delta_check%');
select t.throws('sign rule enforced by the table', format($$insert into public.inventory_movements (organization_id, property_id, item_id, delta, reason, currency) values (t.u(100), t.u(101), %L, -4, 'receipt', 'USD')$$, :'it1'), '%inventory_movements_sign_rules%');

-- idempotency keys are unique per organization, not globally
select t.as_admin();
insert into public.inventory_items (id, organization_id, property_id, sku, name) values (t.u(701), t.u(200), t.u(201), 'TP-ROLL', 'Toilet paper roll B');
select t.as_user(t.u(7));
select t.eq('same key in another organization is independent', (public.record_inventory_movement(t.u(701), 5, 'receipt', null, null, 'k1') ->> 'replayed'), 'false');

-- list_inventory and reads
select t.as_user(t.u(3));
select t.q_eq('viewer sees on_hand', $$select on_hand::text from public.list_inventory(t.u(101)) where sku = 'TP-ROLL'$$, '5');
select t.q_eq('viewer sees below_reorder', $$select below_reorder::text from public.list_inventory(t.u(101)) where sku = 'TP-ROLL'$$, 'true');
select t.q_eq('item without movements has stock 0 and is flagged', $$select on_hand::text || '/' || below_reorder::text || '/' || to_par::text from public.list_inventory(t.u(101)) where sku = 'SHAMP-1'$$, '0/true/100');
select t.q_eq('viewer reads the ledger', $$select count(*)::text from public.inventory_movements where organization_id = t.u(100)$$, '4');
select t.as_user(t.u(4));
select t.q_eq('housekeeping sees stock', $$select count(*)::text from public.list_inventory(t.u(101))$$, '2');
select t.q_eq('housekeeping cannot read the ledger (unit costs)', $$select count(*)::text from public.inventory_movements where organization_id = t.u(100)$$, '0');
select t.q_eq('housekeeping reads items', $$select count(*)::text from public.inventory_items where organization_id = t.u(100)$$, '2');
select t.as_user(t.u(6));
select t.q_eq('accountant reads stock', $$select count(*)::text from public.list_inventory(t.u(101))$$, '2');
select t.as_user(t.u(7));
select t.throws('other tenant: list refused', $$select * from public.list_inventory(t.u(101))$$, 'property not found');
select t.q_eq('other tenant reads 0 items of org A', $$select count(*)::text from public.inventory_items where organization_id = t.u(100)$$, '0');
select t.throws('no client INSERT on items', $$insert into public.inventory_items (organization_id, property_id, sku, name) values (t.u(200), t.u(201), 'Z', 'z')$$, 'permission denied%');
select t.throws('no client INSERT on movements', $$insert into public.inventory_movements (organization_id, property_id, item_id, delta, reason, currency) values (t.u(200), t.u(201), t.u(701), 1, 'receipt', 'USD')$$, 'permission denied%');

-- update_inventory_item and inactive items
select t.as_user(t.u(4));
select t.throws('housekeeping cannot update items', format($$select public.update_inventory_item(%L, p_active => false)$$, :'it1'), 'insufficient privileges');
select t.as_user(t.u(1));
select t.throws('par below reorder on update', format($$select public.update_inventory_item(%L, p_par_level => 3)$$, :'it1'), 'levels must be whole numbers%');
select public.update_inventory_item(:'it1', p_name => 'Toilet paper (2 ply)', p_active => false);
select t.throws('inactive item refuses movements', format($$select public.record_inventory_movement(%L, 1, 'receipt')$$, :'it1'), 'inventory item is inactive');
select t.q_eq('inactive items are not flagged', $$select below_reorder::text from public.list_inventory(t.u(101)) where sku = 'TP-ROLL'$$, 'false');
select public.update_inventory_item(:'it1', p_active => true);
select t.q_eq('update keeps unchanged fields', format($$select name || '/' || reorder_level || '/' || par_level from public.inventory_items where id = %L$$, :'it1'), 'Toilet paper (2 ply)/10/50');
select t.as_admin();
select t.q_eq('item changes audited', format($$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'inventory.item_updated' and entity_id = %L$$, :'it1'), '2');
select t.q_eq('item creation audited', $$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action = 'inventory.item_created'$$, '2');

-- ================================================================== 3. staff shifts
select t.as_user(t.u(1));
select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(1), '08:00', '16:00', 'Floors 1-5') as s1 \gset
select t.throws('overlapping shift refused', $$select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(1), '15:00', '20:00')$$, 'shift overlaps an existing shift of this staff member');
select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(1), '16:00', '20:00') as s2 \gset
select t.ok('back-to-back shifts are allowed (half-open ranges)', :'s2' is not null);
select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(1), '22:00', '06:00', 'Night turndown') as s3 \gset
select t.throws('shift on the next day overlapping the overnight one', $$select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(2), '05:00', '09:00')$$, 'shift overlaps an existing shift of this staff member');
select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(2), '06:00', '09:00') as s4 \gset
select public.create_shift(t.u(101), t.u(2), 'front_desk', t.d(1), '08:00', '16:00') as s5 \gset
select t.ok('another member may work the same hours', :'s5' is not null);
select t.throws('zero length', $$select public.create_shift(t.u(101), t.u(5), 'management', t.d(3), '08:00', '08:00')$$, 'a shift must not be zero length');
select t.throws('longer than 16 hours', $$select public.create_shift(t.u(101), t.u(5), 'management', t.d(3), '06:00', '23:00')$$, 'a shift must not be longer than 16 hours');
select t.throws('invalid department', $$select public.create_shift(t.u(101), t.u(5), 'pool', t.d(3), '08:00', '12:00')$$, 'invalid department');
select t.throws('staff member from another organization', $$select public.create_shift(t.u(101), t.u(7), 'other', t.d(3), '08:00', '12:00')$$, 'staff member is not a member of this organization');
select t.throws('date too far ahead', $$select public.create_shift(t.u(101), t.u(5), 'other', t.d(400), '08:00', '12:00')$$, 'shift date is out of range');
select t.throws('date too far back', $$select public.create_shift(t.u(101), t.u(5), 'other', t.d(-31), '08:00', '12:00')$$, 'shift date is out of range');
select t.throws('card number in note', $$select public.create_shift(t.u(101), t.u(5), 'other', t.d(3), '08:00', '12:00', 'x 4111111111111111')$$, 'invalid note');
select t.as_user(t.u(2));
select t.throws('front_desk cannot schedule', $$select public.create_shift(t.u(101), t.u(2), 'front_desk', t.d(3), '08:00', '12:00')$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot schedule', $$select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(3), '08:00', '12:00')$$, 'insufficient privileges');
select t.throws('housekeeping cannot cancel', format($$select public.cancel_shift(%L)$$, :'s1'), 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant: property not found', $$select public.create_shift(t.u(101), t.u(4), 'other', t.d(3), '08:00', '12:00')$$, 'property not found');
select t.throws('other tenant: shift not found', format($$select public.cancel_shift(%L)$$, :'s1'), 'shift not found');

-- cancelling frees the slot
select t.as_user(t.u(5));
select public.cancel_shift(:'s2');
select t.throws('cancel twice', format($$select public.cancel_shift(%L)$$, :'s2'), 'shift is already cancelled');
select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(1), '17:00', '19:00') as s6 \gset
select t.ok('slot of a cancelled shift can be reused', :'s6' is not null);
select t.as_admin();
select t.q_eq('shift audit rows', $$select count(*)::text from public.audit_logs where organization_id = t.u(100) and action in ('shift.created','shift.cancelled')$$, '7');
select t.throws('exclusion constraint also guards direct inserts', format($$insert into public.staff_shifts (organization_id, property_id, user_id, department, shift_date, starts_at, ends_at) values (t.u(100), t.u(101), t.u(4), 'housekeeping', %L, '09:00', '10:00')$$, (select t.d(1))), '%staff_shifts_no_overlap%');
select t.throws('direct insert longer than 16 hours refused by the table', format($$insert into public.staff_shifts (organization_id, property_id, user_id, department, shift_date, starts_at, ends_at) values (t.u(100), t.u(101), t.u(5), 'management', %L, '01:00', '19:00')$$, (select t.d(5))), '%check constraint%');
select t.throws('shift user must be an org member (FK)', format($$insert into public.staff_shifts (organization_id, property_id, user_id, department, shift_date, starts_at, ends_at) values (t.u(100), t.u(101), t.u(7), 'other', %L, '09:00', '10:00')$$, (select t.d(5))), '%violates foreign key constraint%');

-- RLS: owner/manager see everything, others only their own
select t.as_user(t.u(1));
select t.q_eq('owner lists all shifts', $$select count(*)::text from public.list_shifts(t.u(101), t.d(1), t.d(2))$$, '6');
select t.as_user(t.u(5));
select t.q_eq('manager lists all shifts', $$select count(*)::text from public.list_shifts(t.u(101), t.d(1), t.d(2))$$, '6');
select t.as_user(t.u(4));
select t.q_eq('housekeeping lists only own shifts (incl. cancelled)', $$select count(*)::text from public.list_shifts(t.u(101), t.d(1), t.d(2))$$, '5');
select t.q_eq('table select is restricted by RLS too', $$select count(*)::text from public.staff_shifts where organization_id = t.u(100)$$, '5');
select t.q_eq('no foreign shifts visible', $$select count(*)::text from public.staff_shifts where organization_id = t.u(100) and user_id <> t.u(4)$$, '0');
select t.q_eq('overnight flag', format($$select overnight::text from public.list_shifts(t.u(101), t.d(1), t.d(1)) where shift_id = %L$$, :'s3'), 'true');
select t.q_eq('day shift is not overnight', format($$select overnight::text from public.list_shifts(t.u(101), t.d(1), t.d(1)) where shift_id = %L$$, :'s1'), 'false');
select t.as_user(t.u(2));
select t.q_eq('front_desk sees only the own shift', $$select count(*)::text from public.list_shifts(t.u(101), t.d(0), t.d(7))$$, '1');
select t.as_user(t.u(3));
select t.q_eq('viewer without shifts sees none', $$select count(*)::text from public.list_shifts(t.u(101), t.d(0), t.d(7))$$, '0');
select t.throws('range end before start', $$select * from public.list_shifts(t.u(101), t.d(2), t.d(1))$$, 'invalid date range');
select t.throws('range longer than 366 days', $$select * from public.list_shifts(t.u(101), t.d(0), t.d(366))$$, 'date range is limited to 366 days');
select t.as_user(t.u(7));
select t.throws('other tenant: list refused', $$select * from public.list_shifts(t.u(101), t.d(0), t.d(7))$$, 'property not found');
select t.q_eq('other tenant reads 0 shifts', $$select count(*)::text from public.staff_shifts where organization_id = t.u(100)$$, '0');
select t.throws('no client INSERT on shifts', $$insert into public.staff_shifts (organization_id, property_id, user_id, department, shift_date, starts_at, ends_at) values (t.u(200), t.u(201), t.u(7), 'other', current_date, '08:00', '09:00')$$, 'permission denied%');
select t.throws('no client UPDATE on shifts', $$update public.staff_shifts set note = 'x'$$, 'permission denied%');

-- staffing summary (aggregates, no guest data). Business date +1: departures of the in-house stay, one open clean task.
select t.as_user(t.u(2));
select public.create_housekeeping_task(t.u(121), 'clean', 'Pre-arrival clean') as tk \gset
select t.as_user(t.u(3));
select public.get_staffing_summary(t.u(101), t.d(1)) as ss \gset
select t.eq('housekeeping staff scheduled', (:'ss'::jsonb) -> 'departments' -> 'housekeeping' ->> 'staff', '1');
select t.eq('housekeeping shifts (cancelled excluded)', (:'ss'::jsonb) -> 'departments' -> 'housekeeping' ->> 'shifts', '3');
select t.eq('housekeeping minutes (480 + 480 + 120)', (:'ss'::jsonb) -> 'departments' -> 'housekeeping' ->> 'scheduled_minutes', '1080');
select t.eq('front desk minutes', (:'ss'::jsonb) -> 'departments' -> 'front_desk' ->> 'scheduled_minutes', '480');
select t.eq('department without shifts is present with zeros', (:'ss'::jsonb) -> 'departments' -> 'maintenance' ->> 'staff', '0');
select t.eq('total distinct staff', (:'ss'::jsonb) ->> 'total_staff', '2');
select t.eq('open clean tasks', (:'ss'::jsonb) -> 'housekeeping' ->> 'open_clean_tasks', '1');
select t.eq('dirty rooms', (:'ss'::jsonb) -> 'housekeeping' ->> 'dirty_rooms', '1');
select t.eq('departures expected that day', (:'ss'::jsonb) -> 'housekeeping' ->> 'departures_expected', '1');
select t.eq('departures remaining', (:'ss'::jsonb) -> 'housekeeping' ->> 'departures_remaining', '1');
select t.eq('stayovers', (:'ss'::jsonb) -> 'housekeeping' ->> 'stayovers', '0');
select t.eq('tasks per scheduled housekeeper', (:'ss'::jsonb) -> 'housekeeping' ->> 'tasks_per_scheduled_housekeeper', '1.0');
select t.ok('summary carries no guest fields', (:'ss'::text) !~* 'guest|email|phone|first_name');
select t.as_user(t.u(4));
select t.ok('housekeeping may read the summary', public.get_staffing_summary(t.u(101)) is not null);
select t.as_user(t.u(7));
select t.throws('other tenant: summary refused', $$select public.get_staffing_summary(t.u(101), t.d(1))$$, 'property not found');
select t.as_anon();
select t.throws('anon cannot call the summary', $$select public.get_staffing_summary(t.u(101), t.d(1))$$, 'permission denied%');

-- ================================================================== 4/5. forecast and analytics fixtures
-- Live reservations through the RPC (created today): rocc (today, 1 night, checked in), rx (+1..+3), ry (+2..+4), a cancelled one.
select t.as_user(t.u(2));
select t.mkres(1, 3) as rx \gset
select t.mkres(2, 4) as ry \gset
select t.mkres(1, 2) as rc \gset
select public.cancel_reservation(:'rc', 'Guest changed plans');
-- Historic reservations (privileged insert, one night each, rate 100.00 .. 150.00 USD):
--   night T-6: H1 12000, H2 12000 (booked T-6), H4 9000 phone (booked T-8), H5 8000 (booked T-2), H7 cancelled
--   night T-13: H6 15000 booking_site, H6b 11000 (both booked T-13); night T-5: H8 no-show
--   H9 corporate: booked nights T-4..T-2 (30000) but departed early, history says checked out on T-3
select t.as_admin();
insert into public.guests (id, organization_id, property_id, first_name, last_name)
values (t.u(900), t.u(100), t.u(101), 'History', 'Fixture');
create function t.hist(p_code text, p_night int, p_nights int, p_status text, p_total bigint, p_source text, p_booked int)
returns uuid language sql as $$
  insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out,
                                   status, total_minor, currency, source, created_at)
  values (t.u(100), t.u(101), 'HIST-' || p_code, t.u(900), t.u(110), t.d(p_night), t.d(p_night + p_nights), p_status, p_total, 'USD',
          p_source, (t.d(p_booked) + time '12:00') at time zone 'America/New_York')
  returning id
$$;
select t.hist('H1', -6, 1, 'checked_out', 12000, 'direct', -6);
select t.hist('H2', -6, 1, 'checked_out', 12000, 'direct', -6);
select t.hist('H4', -6, 1, 'checked_out', 9000, 'phone', -8);
select t.hist('H5', -6, 1, 'checked_out', 8000, 'direct', -2);
select t.hist('H7', -6, 1, 'cancelled', 12000, 'direct', -6);
select t.hist('H6', -13, 1, 'checked_out', 15000, 'booking_site', -13);
select t.hist('H6B', -13, 1, 'checked_out', 11000, 'direct', -13);
select t.hist('H8', -5, 1, 'no_show', 10000, 'phone', -5);
select t.hist('H9', -4, 3, 'checked_out', 30000, 'corporate', -10) as h9 \gset
insert into public.reservation_history (organization_id, property_id, reservation_id, action, from_status, to_status, created_at)
values (t.u(100), t.u(101), :'h9', 'checked_out', 'checked_in', 'checked_out', (t.d(-3) + time '12:00') at time zone 'America/New_York');

-- ================================================================== 4. forecast
select t.as_user(t.u(4));
select t.throws('housekeeping has no forecast access', $$select * from public.get_occupancy_forecast(t.u(101), t.d(0), 5)$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant: property not found', $$select * from public.get_occupancy_forecast(t.u(101), t.d(0), 5)$$, 'property not found');
select t.as_user(t.u(3));
select t.throws('0 days refused', $$select * from public.get_occupancy_forecast(t.u(101), t.d(0), 0)$$, 'days must be between 1 and 90');
select t.throws('91 days refused', $$select * from public.get_occupancy_forecast(t.u(101), t.d(0), 91)$$, 'days must be between 1 and 90');
select t.throws('missing start date', $$select * from public.get_occupancy_forecast(t.u(101), null, 5)$$, 'invalid start date');
select t.q_eq('one row per day', $$select count(*)::text from public.get_occupancy_forecast(t.u(101), t.d(0), 90)$$, '90');
select t.eq('sellable rooms (5 rooms, 1 out of order)', t.fc(1, 5, 1, 'sellable_rooms'), '4');
-- today and following days (on the books)
select t.eq('today: on the books', t.fc(0, 5, 0, 'otb_room_nights'), '1');
select t.eq('today: occupancy 1/4', t.fc(0, 5, 0, 'otb_occupancy_pct'), '25.0');
select t.eq('today: arrivals', t.fc(0, 5, 0, 'arrivals'), '1');
select t.eq('today: revenue', t.fc(0, 5, 0, 'otb_revenue_minor'), '10000');
select t.eq('+1: departures of the in-house stay', t.fc(0, 5, 1, 'departures'), '1');
select t.eq('+1: cancelled reservation is not on the books', t.fc(0, 5, 1, 'otb_room_nights'), '1');
select t.eq('+2: two stays', t.fc(0, 5, 2, 'otb_room_nights'), '2');
select t.eq('+2: occupancy 2/4', t.fc(0, 5, 2, 'otb_occupancy_pct'), '50.0');
select t.eq('+2: revenue is the per-night share', t.fc(0, 5, 2, 'otb_revenue_minor'), '20000');
select t.eq('+3: departure of the first future stay', t.fc(0, 5, 3, 'departures'), '1');
select t.eq('+4: nothing on the books', t.fc(0, 5, 4, 'otb_room_nights'), '0');
select t.eq('+4: departure', t.fc(0, 5, 4, 'departures'), '1');
-- pickup from history: for +1 (lead 1) the comparison nights are T-6 and T-13, each with 2 bookings made that day
select t.eq('+1: two comparison dates', t.fc(0, 5, 1, 'history_samples'), '2');
select t.eq('+1: average additional bookings', t.fc(0, 5, 1, 'pickup_avg_additional'), '2.0');
select t.eq('+1: history exists', t.fc(0, 5, 1, 'no_history'), 'false');
select t.eq('+1: pickup estimate = OTB + 2', t.fc(0, 5, 1, 'pickup_estimate_room_nights'), '3');
select t.eq('+1: estimate occupancy', t.fc(0, 5, 1, 'pickup_estimate_occupancy_pct'), '75.0');
select t.eq('+1: projected revenue = OTB + 2 x ADR', t.fc(0, 5, 1, 'projected_revenue_minor'), '30000');
select t.eq('+2: comparison dates exist but nothing was picked up', t.fc(0, 5, 2, 'pickup_avg_additional'), '0.0');
select t.eq('+2: estimate equals OTB', t.fc(0, 5, 2, 'pickup_estimate_room_nights'), '2');
select t.eq('+4: two comparison dates (T-3 and T-10)', t.fc(0, 5, 4, 'history_samples'), '2');
-- actuals for past days
select t.eq('past day: no pickup is applied', t.fc(-6, 1, -6, 'history_samples'), '0');
select t.eq('past day: no_history flag only for future days', t.fc(-6, 1, -6, 'no_history'), 'false');
select t.eq('past day: on the books excludes cancelled', t.fc(-6, 1, -6, 'otb_room_nights'), '4');
select t.eq('past day: estimate = actuals', t.fc(-6, 1, -6, 'pickup_estimate_room_nights'), '4');
select t.eq('past day: occupancy 4/4', t.fc(-6, 1, -6, 'otb_occupancy_pct'), '100.0');
select t.eq('past day: revenue', t.fc(-6, 1, -6, 'otb_revenue_minor'), '41000');
select t.eq('past day: arrivals', t.fc(-6, 1, -6, 'arrivals'), '4');
select t.eq('past day: no-show is not on the books', t.fc(-5, 1, -5, 'otb_room_nights'), '0');
select t.eq('early departure: booked nights stay on the books', t.fc(-4, 3, -2, 'otb_room_nights'), '1');
select t.as_user(t.u(1));
select t.ok('owner may read the forecast', (select count(*) from public.get_occupancy_forecast(t.u(101), t.d(0), 7)) = 7);
select t.as_user(t.u(2));
select t.ok('front_desk may read the forecast', (select count(*) from public.get_occupancy_forecast(t.u(101), t.d(0), 7)) = 7);
select t.as_user(t.u(6));
select t.ok('accountant may read the forecast', (select count(*) from public.get_occupancy_forecast(t.u(101), t.d(0), 7)) = 7);
select t.ok('forecast has no guest columns', (select to_jsonb(f)::text !~* 'guest|email|name' from public.get_occupancy_forecast(t.u(101), t.d(0), 1) f));
select t.as_anon();
select t.throws('anon cannot call the forecast', $$select * from public.get_occupancy_forecast(t.u(101), t.d(0), 5)$$, 'permission denied%');

-- no history at all: a property whose first booking is today
select t.as_user(t.u(7));
select t.ok('property B forecast works for its owner', (select count(*) from public.get_occupancy_forecast(t.u(201), t.d(0), 3)) = 3);
select t.q_eq('empty property: no_history flagged on future days', $$select count(*)::text from public.get_occupancy_forecast(t.u(201), t.d(0), 3) where no_history$$, '3');
select t.q_eq('empty property: estimate = OTB = 0', $$select max(pickup_estimate_room_nights)::text from public.get_occupancy_forecast(t.u(201), t.d(0), 3)$$, '0');
select t.q_eq('empty property: sellable 1', $$select max(sellable_rooms)::text from public.get_occupancy_forecast(t.u(201), t.d(0), 3)$$, '1');

-- ================================================================== 5. analytics
select t.as_user(t.u(3));
select public.get_analytics_report(t.u(101), t.d(-14), t.d(-1)) as ar \gset
select t.eq('days in range', (:'ar'::jsonb) ->> 'days', '14');
select t.eq('room nights sold (early departure counted up to the check-out entry)', (:'ar'::jsonb) -> 'totals' ->> 'room_nights_sold', '7');
select t.eq('available room nights', (:'ar'::jsonb) -> 'totals' ->> 'available_room_nights', '56');
select t.eq('occupancy', (:'ar'::jsonb) -> 'totals' ->> 'occupancy_pct', '12.5');
select t.eq('room revenue', (:'ar'::jsonb) -> 'totals' ->> 'room_revenue_minor', '77000');
select t.eq('adr', (:'ar'::jsonb) -> 'totals' ->> 'adr_minor', '11000');
select t.eq('revpar', (:'ar'::jsonb) -> 'totals' ->> 'revpar_minor', '1375');
select t.eq('bookings by arrival date', (:'ar'::jsonb) -> 'totals' ->> 'bookings', '9');
select t.eq('cancellations', (:'ar'::jsonb) -> 'totals' ->> 'cancellations', '1');
select t.eq('cancellation rate', (:'ar'::jsonb) -> 'totals' ->> 'cancellation_rate_pct', '11.1');
select t.eq('no-shows', (:'ar'::jsonb) -> 'totals' ->> 'no_shows', '1');
select t.eq('average length of stay', (:'ar'::jsonb) -> 'totals' ->> 'average_length_of_stay', '1.29');
select t.eq('by_day has one entry per day', jsonb_array_length((:'ar'::jsonb) -> 'by_day')::text, '14');
select t.eq('by_day: first day is the range start', (:'ar'::jsonb) -> 'by_day' -> 0 ->> 'date', (select t.d(-14))::text);
select t.eq('by_day: T-6 sold', (select e ->> 'room_nights_sold' from jsonb_array_elements((:'ar'::jsonb) -> 'by_day') e where e ->> 'date' = (select t.d(-6))::text), '4');
select t.eq('by_day: T-6 revenue', (select e ->> 'room_revenue_minor' from jsonb_array_elements((:'ar'::jsonb) -> 'by_day') e where e ->> 'date' = (select t.d(-6))::text), '41000');
select t.eq('by_day: T-6 occupancy', (select e ->> 'occupancy_pct' from jsonb_array_elements((:'ar'::jsonb) -> 'by_day') e where e ->> 'date' = (select t.d(-6))::text), '100.0');
select t.eq('by_day: T-3 is empty after the early departure', (select e ->> 'room_nights_sold' from jsonb_array_elements((:'ar'::jsonb) -> 'by_day') e where e ->> 'date' = (select t.d(-3))::text), '0');
select t.eq('by_day: T-4 revenue', (select e ->> 'room_revenue_minor' from jsonb_array_elements((:'ar'::jsonb) -> 'by_day') e where e ->> 'date' = (select t.d(-4))::text), '10000');
select t.eq('by_day sums to the total', (select sum((e ->> 'room_revenue_minor')::bigint)::text from jsonb_array_elements((:'ar'::jsonb) -> 'by_day') e), '77000');
select t.eq('by_room_type has both types', jsonb_array_length((:'ar'::jsonb) -> 'by_room_type')::text, '2');
select t.eq('by_room_type: DLX first (ordered by code)', (:'ar'::jsonb) -> 'by_room_type' -> 0 ->> 'code', 'DLX');
select t.eq('by_room_type: DLX unsold', (:'ar'::jsonb) -> 'by_room_type' -> 0 ->> 'room_nights_sold', '0');
select t.eq('by_room_type: STD sold', (:'ar'::jsonb) -> 'by_room_type' -> 1 ->> 'room_nights_sold', '7');
select t.eq('by_room_type: STD sellable rooms (out of order excluded)', (:'ar'::jsonb) -> 'by_room_type' -> 1 ->> 'sellable_rooms', '3');
select t.eq('by_room_type: STD occupancy 7/42', (:'ar'::jsonb) -> 'by_room_type' -> 1 ->> 'occupancy_pct', '16.7');
select t.eq('by_room_type: STD revpar', (:'ar'::jsonb) -> 'by_room_type' -> 1 ->> 'revpar_minor', '1833');
select t.eq('by_source: ordered by revenue, direct first', (:'ar'::jsonb) -> 'by_source' -> 0 ->> 'source', 'direct');
select t.eq('by_source: direct revenue', (:'ar'::jsonb) -> 'by_source' -> 0 ->> 'room_revenue_minor', '43000');
select t.eq('by_source: direct bookings', (:'ar'::jsonb) -> 'by_source' -> 0 ->> 'bookings', '5');
select t.eq('by_source: direct cancellations', (:'ar'::jsonb) -> 'by_source' -> 0 ->> 'cancellations', '1');
select t.eq('by_source: direct share', (:'ar'::jsonb) -> 'by_source' -> 0 ->> 'revenue_share_pct', '55.8');
select t.eq('by_source: last is phone', (:'ar'::jsonb) -> 'by_source' -> 3 ->> 'source', 'phone');
select t.eq('by_source: phone bookings include the no-show', (:'ar'::jsonb) -> 'by_source' -> 3 ->> 'bookings', '2');
select t.eq('by_source: revenue adds up to the total', (select sum((e ->> 'room_revenue_minor')::bigint)::text from jsonb_array_elements((:'ar'::jsonb) -> 'by_source') e), '77000');
-- agreement with get_dashboard for the business date
select public.get_analytics_report(t.u(101), t.d(0), t.d(0)) as at0 \gset
select public.get_dashboard(t.u(101)) as db0 \gset
select t.eq('today: sold = in_house', (:'at0'::jsonb) -> 'totals' ->> 'room_nights_sold', (:'db0'::jsonb) ->> 'in_house');
select t.eq('today: revenue = dashboard', (:'at0'::jsonb) -> 'totals' ->> 'room_revenue_minor', (:'db0'::jsonb) -> 'revenue' ->> 'room_revenue_today_minor');
select t.eq('today: ADR = dashboard', (:'at0'::jsonb) -> 'totals' ->> 'adr_minor', (:'db0'::jsonb) -> 'revenue' ->> 'adr_minor');
select t.eq('today: RevPAR = dashboard', (:'at0'::jsonb) -> 'totals' ->> 'revpar_minor', (:'db0'::jsonb) -> 'revenue' ->> 'revpar_minor');
select t.eq('today: occupancy = dashboard', (:'at0'::jsonb) -> 'totals' ->> 'occupancy_pct', (:'db0'::jsonb) -> 'occupancy' ->> 'percent');
-- roles, validation, tenancy
select t.as_user(t.u(1));
select t.ok('owner may read analytics', public.get_analytics_report(t.u(101), t.d(-3), t.d(-1)) is not null);
select t.as_user(t.u(5));
select t.ok('manager may read analytics', public.get_analytics_report(t.u(101), t.d(-3), t.d(-1)) is not null);
select t.as_user(t.u(6));
select t.ok('accountant may read analytics', public.get_analytics_report(t.u(101), t.d(-3), t.d(-1)) is not null);
select t.as_user(t.u(2));
select t.throws('front_desk has no analytics access', $$select public.get_analytics_report(t.u(101), t.d(-3), t.d(-1))$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping has no analytics access', $$select public.get_analytics_report(t.u(101), t.d(-3), t.d(-1))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant: property not found', $$select public.get_analytics_report(t.u(101), t.d(-3), t.d(-1))$$, 'property not found');
select t.as_user(t.u(1));
select t.throws('range end before start', $$select public.get_analytics_report(t.u(101), t.d(0), t.d(-1))$$, 'invalid date range');
select t.throws('missing dates', $$select public.get_analytics_report(t.u(101), null, t.d(-1))$$, 'invalid date range');
select t.throws('range of 367 days', $$select public.get_analytics_report(t.u(101), t.d(-366), t.d(0))$$, 'date range is limited to 366 days');
select t.ok('range of 366 days accepted', public.get_analytics_report(t.u(101), t.d(-365), t.d(0)) is not null);
select t.eq('empty range still has one row per day', jsonb_array_length(public.get_analytics_report(t.u(101), t.d(30), t.d(32)) -> 'by_day')::text, '3');
select t.eq('empty range: zero division handled', public.get_analytics_report(t.u(101), t.d(30), t.d(32)) -> 'totals' ->> 'adr_minor', '0');
select t.as_anon();
select t.throws('anon cannot call analytics', $$select public.get_analytics_report(t.u(101), t.d(-3), t.d(-1))$$, 'permission denied%');

-- ================================================================== Quinn additions (Phase 10 verification): boundaries, replay roles, cross-tenant leakage
select t.as_user(t.u(1));
select public.create_inventory_item(t.u(101), 'BND-1', 'Boundary item', 'each', 'general', 2, 10) as it3 \gset
select public.record_inventory_movement(:'it3', 5, 'receipt', null, null, 'bnd-rc') as bm0 \gset
select t.as_user(t.u(4));
select t.eq('usage down to exactly zero is allowed', (public.record_inventory_movement(:'it3', -5, 'usage', 'to zero', null, 'bnd-use') ->> 'on_hand'), '0');
select t.eq('replay of the same usage key does not take stock twice', (public.record_inventory_movement(:'it3', -5, 'usage', 'to zero', null, 'bnd-use') ->> 'replayed'), 'true');
select t.throws('usage of one more unit at zero stock is refused', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'it3'), 'insufficient stock');
select t.throws('housekeeping cannot replay the owner''s receipt key (role is checked before the replay lookup)', format($$select public.record_inventory_movement(%L, 5, 'receipt', null, null, 'bnd-rc')$$, :'it3'), 'insufficient privileges');
select t.throws('housekeeping cannot reuse its usage key for a different quantity', format($$select public.record_inventory_movement(%L, -4, 'usage', 'to zero', null, 'bnd-use')$$, :'it3'), 'idempotency key was already used for a different posting');
select t.as_admin();
select t.q_eq('boundary item ledger has exactly 2 rows (receipt and one usage)', format($$select count(*)::text from public.inventory_movements where item_id = %L$$, :'it3'), '2');
select t.q_eq('boundary item stock is zero', format($$select coalesce(sum(delta),0)::text from public.inventory_movements where item_id = %L$$, :'it3'), '0');
select t.throws('an item that has ledger rows cannot be deleted (history is kept)', format($$delete from public.inventory_items where id = %L$$, :'it3'), '%');
select t.q_eq('the item and its ledger survive the refused delete', format($$select count(*)::text from public.inventory_movements where item_id = %L$$, :'it3'), '2');

-- Cross-tenant leakage: a busy property in organization B must not change any figure of property A.
insert into public.guests (id, organization_id, property_id, first_name, last_name) values (t.u(910), t.u(200), t.u(201), 'Other', 'Tenant');
insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, check_in, check_out, status, total_minor, currency, source, created_at)
values (t.u(200), t.u(201), 'BRAVO-1', t.u(910), t.u(210), t.d(0), t.d(1), 'confirmed', 99900, 'USD', 'direct', now()),
       (t.u(200), t.u(201), 'BRAVO-2', t.u(910), t.u(210), t.d(-6), t.d(-5), 'checked_out', 88800, 'USD', 'direct', now() - interval '6 days');
select t.as_user(t.u(3));
select t.eq('forecast A today is unchanged by B bookings (on the books)', t.fc(0, 5, 0, 'otb_room_nights'), '1');
select t.eq('forecast A today is unchanged by B bookings (revenue)', t.fc(0, 5, 0, 'otb_revenue_minor'), '10000');
select t.eq('forecast A pickup history ignores B history', t.fc(0, 5, 1, 'history_samples'), '2');
select t.eq('forecast A past day ignores B bookings', t.fc(-6, 1, -6, 'otb_room_nights'), '4');
select public.get_analytics_report(t.u(101), t.d(-14), t.d(-1)) as ar2 \gset
select t.eq('analytics A revenue unchanged by B bookings', (:'ar2'::jsonb) -> 'totals' ->> 'room_revenue_minor', '77000');
select t.eq('analytics A bookings unchanged by B bookings', (:'ar2'::jsonb) -> 'totals' ->> 'bookings', '9');
select t.as_user(t.u(7));
select t.eq('forecast B sees only its own booking today', (select otb_room_nights::text from public.get_occupancy_forecast(t.u(201), t.d(0), 1)), '1');
select t.eq('forecast B revenue is its own', (select otb_revenue_minor::text from public.get_occupancy_forecast(t.u(201), t.d(0), 1)), '99900');
select t.eq('analytics B sees only its own revenue', (public.get_analytics_report(t.u(201), t.d(-14), t.d(-1)) -> 'totals' ->> 'room_revenue_minor'), '88800');
select t.throws('B cannot read A''s forecast by property id', $$select * from public.get_occupancy_forecast(t.u(101), t.d(0), 3)$$, 'property not found');
select t.throws('B cannot list A''s inventory by property id', $$select * from public.list_inventory(t.u(101))$$, 'property not found');

-- ================================================================== structure: privileges and function hygiene
select t.as_admin();
select t.q_eq('RLS enabled on all four new tables', $$select count(*)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('maintenance_work_orders','inventory_items','inventory_movements','staff_shifts') and c.relrowsecurity$$, '4');
select t.q_eq('new RPCs are SECURITY INVOKER wrappers with an empty search_path', $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('create_work_order','assign_work_order','update_work_order_status','create_inventory_item','update_inventory_item','record_inventory_movement','list_inventory','create_shift','cancel_shift','list_shifts','get_staffing_summary','get_occupancy_forecast','get_analytics_report') and not p.prosecdef and p.proconfig @> array['search_path=""']$$, '13');
select t.q_eq('new impls are SECURITY DEFINER with an empty search_path', $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname ~ '^(create_work_order|assign_work_order|update_work_order_status|create_inventory_item|update_inventory_item|record_inventory_movement|list_inventory|create_shift|cancel_shift|get_staffing_summary|get_occupancy_forecast|get_analytics_report)_impl$' and p.prosecdef and p.proconfig @> array['search_path=""']$$, '12');
select t.q_eq('anon holds EXECUTE on none of the new public functions', $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('create_work_order','assign_work_order','update_work_order_status','create_inventory_item','update_inventory_item','record_inventory_movement','list_inventory','create_shift','cancel_shift','list_shifts','get_staffing_summary','get_occupancy_forecast','get_analytics_report') and has_function_privilege('anon', p.oid, 'execute')$$, '0');
select t.q_eq('internal helpers have no client EXECUTE', $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname in ('stay_nights','inventory_on_hand','work_order_transition_ok','guard_work_order_transition') and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))$$, '0');
select t.q_eq('anon has no table privilege on the new tables', $$select count(*)::text from information_schema.role_table_grants where table_schema = 'public' and table_name in ('maintenance_work_orders','inventory_items','inventory_movements','staff_shifts') and grantee = 'anon'$$, '0');
select t.q_eq('authenticated has SELECT only on the new tables', $$select count(*)::text from information_schema.role_table_grants where table_schema = 'public' and table_name in ('maintenance_work_orders','inventory_items','inventory_movements','staff_shifts') and grantee = 'authenticated' and privilege_type <> 'SELECT'$$, '0');
rollback;
