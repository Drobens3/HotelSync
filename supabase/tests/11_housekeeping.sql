-- Housekeeping tasks and room status RPCs: roles, transitions, task side effects, PII, tenancy.
begin;
\i _helpers.sql
\i _fixture_ops.sql

-- Departure creates a task and a dirty room.
select t.as_user(t.u(2));
select t.mkres(0, 1) as r1 \gset
select public.check_in(:'r1', t.u(120)) as f1 \gset
select public.record_payment(:'f1', 10000, 'cash');
select public.check_out(:'r1') as co \gset
select t.eq('check_out returns the housekeeping task id', ((:'co'::jsonb ->> 'housekeeping_task_id') is not null)::text, 'true');
select t.q_eq('room is dirty after check-out', $$select status from public.rooms where id = t.u(120)$$, 'dirty');
select t.q_eq('exactly one open clean task', $$select count(*)::text from public.housekeeping_tasks where room_id = t.u(120) and task_type = 'clean' and status = 'open'$$, '1');

-- Housekeeping sees rooms and tasks, never guests.
select t.as_user(t.u(4));
select t.q_eq('housekeeping reads the task', $$select count(*)::text from public.housekeeping_tasks$$, '1');
select t.q_eq('housekeeping reads rooms', $$select count(*)::text from public.rooms$$, '5');
select t.q_eq('housekeeping reads 0 guests', $$select count(*)::text from public.guests$$, '0');
select t.as_user(t.u(3));
select t.q_eq('viewer reads tasks (no guest data in them)', $$select count(*)::text from public.housekeeping_tasks$$, '1');
select t.throws('viewer cannot start a task', format($$select public.start_housekeeping_task(%L)$$, (:'co'::jsonb ->> 'housekeeping_task_id')), 'insufficient privileges');
select t.throws('viewer cannot update_room_status', $$select public.update_room_status(t.u(120), 'clean')$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot update_room_status', $$select public.update_room_status(t.u(120), 'clean')$$, 'insufficient privileges');

-- Housekeeping workflow: start -> complete -> room becomes clean.
select t.as_user(t.u(4));
select public.start_housekeeping_task((:'co'::jsonb ->> 'housekeeping_task_id')::uuid);
select t.q_eq('task in progress and assigned to the caller', $$select status || '/' || (assigned_to = t.u(4))::text from public.housekeeping_tasks$$, 'in_progress/true');
select t.throws('start twice refused', format($$select public.start_housekeeping_task(%L)$$, (:'co'::jsonb ->> 'housekeeping_task_id')), 'task cannot be started in its current status');
select public.complete_housekeeping_task((:'co'::jsonb ->> 'housekeeping_task_id')::uuid);
select t.q_eq('task done with completion data', $$select status || '/' || (completed_by = t.u(4))::text || '/' || (completed_at is not null)::text from public.housekeeping_tasks$$, 'done/true/true');
select t.q_eq('room clean after the clean task is completed', $$select status from public.rooms where id = t.u(120)$$, 'clean');
select t.throws('complete twice refused', format($$select public.complete_housekeeping_task(%L)$$, (:'co'::jsonb ->> 'housekeeping_task_id')), 'task is already completed');
select t.q_eq('housekeeping cannot read the audit log (Vera M3)', $$select count(*)::text from public.audit_logs$$, '0');
select t.as_admin();
select t.q_eq('task completion audited', format($$select count(*)::text from public.audit_logs where action = 'housekeeping.task_completed' and entity_id = %L$$, (:'co'::jsonb ->> 'housekeeping_task_id')), '1');
select t.as_user(t.u(4));

-- update_room_status: housekeeping may only go dirty -> clean -> inspected.
select t.as_admin();
update public.rooms set status = 'dirty' where id = t.u(121);
select t.as_user(t.u(4));
select t.throws('housekeeping cannot jump dirty -> inspected', $$select public.update_room_status(t.u(121), 'inspected')$$, 'insufficient privileges');
select t.throws('housekeeping cannot mark out_of_order', $$select public.update_room_status(t.u(121), 'out_of_order', 'broken tap')$$, 'insufficient privileges');
select t.throws('housekeeping cannot mark available', $$select public.update_room_status(t.u(121), 'available')$$, 'insufficient privileges');
select t.eq('dirty -> clean by housekeeping', public.update_room_status(t.u(121), 'clean'), 'clean');
select t.eq('clean -> inspected by housekeeping', public.update_room_status(t.u(121), 'inspected'), 'inspected');
select t.throws('housekeeping cannot reopen an inspected room', $$select public.update_room_status(t.u(121), 'dirty')$$, 'insufficient privileges');
select t.as_admin();
select t.q_eq('status change audited', $$select details ->> 'from' || '>' || (details ->> 'to') from public.audit_logs where action = 'room.status_changed' and organization_id = t.u(100) and details ->> 'to' = 'inspected'$$, 'clean>inspected');
select t.as_user(t.u(4));
select t.throws('invalid status refused', $$select public.update_room_status(t.u(121), 'sleeping')$$, 'invalid room status');
select t.throws('occupied cannot be set by hand', $$select public.update_room_status(t.u(121), 'occupied')$$, 'invalid room status');
select t.throws('unknown room', $$select public.update_room_status(t.u(999), 'clean')$$, 'room not found');

-- A matching open task is closed when the room status is set directly.
select t.as_user(t.u(2));
select public.create_housekeeping_task(t.u(122), 'clean', 'Pre-arrival clean') as tk \gset
select t.throws('duplicate open task refused', $$select public.create_housekeeping_task(t.u(122), 'clean')$$, 'an open task of this type already exists for the room');
select t.eq('front_desk sets room dirty', public.update_room_status(t.u(122), 'dirty'), 'dirty');
select t.eq('front_desk sets room clean', public.update_room_status(t.u(122), 'clean'), 'clean');
select t.q_eq('clean task closed by the status change', format($$select status from public.housekeeping_tasks where id = %L$$, :'tk'), 'done');

-- Out of order needs a reason; housekeeping cannot bring the room back.
select t.throws('out_of_order without reason refused', $$select public.update_room_status(t.u(122), 'out_of_order')$$, 'a reason of 3-200 characters is required');
select t.eq('front_desk sets out_of_order with reason', public.update_room_status(t.u(122), 'out_of_order', 'Water leak in bathroom'), 'out_of_order');
select t.q_eq('reason is audited', $$select details ->> 'reason' from public.audit_logs where action = 'room.status_changed' and organization_id = t.u(100) and details ->> 'to' = 'out_of_order'$$, 'Water leak in bathroom');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot bring an out_of_order room back', $$select public.update_room_status(t.u(122), 'clean')$$, 'insufficient privileges');
select t.as_user(t.u(5));
select t.eq('manager returns the room to service as dirty', public.update_room_status(t.u(122), 'dirty'), 'dirty');
select t.eq('same status is a no-op', public.update_room_status(t.u(122), 'dirty'), 'dirty');

-- Occupied rooms cannot be changed by hand.
select t.as_user(t.u(2));
select t.mkres(0, 1) as r2 \gset
select public.check_in(:'r2', t.u(120)) as f2 \gset
select t.throws('occupied room cannot be changed by hand', $$select public.update_room_status(t.u(120), 'dirty')$$, 'room is occupied; use check-out');

-- Manual tasks.
select t.ok('inspect task created', public.create_housekeeping_task(t.u(121), 'inspect', 'VIP inspection') is not null);
select t.throws('bad task type', $$select public.create_housekeeping_task(t.u(121), 'vacuum')$$, 'invalid task type');
select t.throws('assignee must belong to the organization', $$select public.create_housekeeping_task(t.u(121), 'turndown', null, t.u(7))$$, 'assignee is not eligible');
select t.ok('assignee from the organization accepted', public.create_housekeeping_task(t.u(121), 'turndown', null, t.u(4)) is not null);
select t.throws('card number in notes refused', $$select public.create_housekeeping_task(t.u(123), 'clean', 'card 4111 1111 1111 1111')$$, 'invalid notes');
select t.as_user(t.u(4));
select public.complete_housekeeping_task((select id from public.housekeeping_tasks where task_type = 'inspect'));
select t.q_eq('inspect task sets a clean/dirty room to inspected', $$select status from public.rooms where id = t.u(121)$$, 'inspected');
select t.q_eq('housekeeping sees no guest rows throughout', $$select count(*)::text from public.guests$$, '0');

-- ===================================================== cross-tenant
select t.as_user(t.u(7));
select t.q_eq('B reads 0 housekeeping tasks', $$select count(*)::text from public.housekeeping_tasks$$, '0');
select t.throws('B: update_room_status on A room', $$select public.update_room_status(t.u(120), 'clean')$$, 'room not found');
select t.throws('B: create_housekeeping_task on A room', $$select public.create_housekeeping_task(t.u(120), 'clean')$$, 'room not found');
select t.as_admin();
select id as any_task from public.housekeeping_tasks limit 1 \gset
select t.as_user(t.u(7));
select t.throws('B: start task of A', format($$select public.start_housekeeping_task(%L)$$, :'any_task'), 'task not found');
select t.throws('B: complete task of A', format($$select public.complete_housekeeping_task(%L)$$, :'any_task'), 'task not found');
select t.as_anon();
select t.throws('anon cannot call update_room_status', $$select public.update_room_status(t.u(120), 'clean')$$, 'permission denied%');
select t.throws('anon cannot read tasks', $$select * from public.housekeeping_tasks$$, 'permission denied%');
rollback;
