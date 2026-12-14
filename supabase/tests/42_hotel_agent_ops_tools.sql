-- Phase 10 hotel agent operations tools: fixed role maps, proposal allow-list, approval rules, and the RPCs that run as the approver.
-- Covers migration 20261220000002_hotel_agent_ops_tools.sql. The whole file runs in a rolled-back transaction.
begin;
\i _helpers.sql
select t.set_signing_secret();
\i _fixture_ops.sql

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function t.sha(p_id uuid) returns text language sql security definer as $$ select args_sha256 from public.hotel_agent_proposals where id = p_id $$;
create function t.prop(p_conv text, p_tool text, p_args jsonb) returns uuid language sql as $$
  select ((public.create_hotel_proposal((select v::uuid from ctx where k = p_conv), p_tool, p_args, 'test proposal'))->>'id')::uuid $$;

-- ================================================================== 1. maps and allow-list (structure)
select t.as_admin();
select t.q_eq('the ten original write tools keep their proposer roles',
  $$select count(*)::text from (values ('create_reservation','owner,manager,front_desk'),('cancel_reservation','owner,manager,front_desk'),('mark_no_show','owner,manager,front_desk'),
     ('assign_room','owner,manager,front_desk'),('check_in','owner,manager,front_desk'),('check_out','owner,manager,front_desk'),('post_charge','owner,manager,front_desk,accountant'),
     ('record_payment','owner,manager,front_desk,accountant'),('update_room_status','owner,manager,front_desk,housekeeping'),('complete_housekeeping_task','owner,manager,front_desk,housekeeping')) v(tool, roles)
     where array_to_string(private.hotel_tool_roles(v.tool), ',') = v.roles$$, '10');
select t.q_eq('the ten original write tools keep their approver roles (record_payment still excludes front_desk)',
  $$select count(*)::text from (values ('create_reservation','owner,manager,front_desk'),('cancel_reservation','owner,manager,front_desk'),('mark_no_show','owner,manager,front_desk'),
     ('assign_room','owner,manager,front_desk'),('check_in','owner,manager,front_desk'),('check_out','owner,manager,front_desk'),('post_charge','owner,manager,front_desk,accountant'),
     ('record_payment','owner,manager,accountant'),('update_room_status','owner,manager,front_desk,housekeeping'),('complete_housekeeping_task','owner,manager,front_desk,housekeeping')) v(tool, roles)
     where array_to_string(private.hotel_tool_approvers(v.tool), ',') = v.roles$$, '10');

select t.eq('create_work_order: proposer roles', array_to_string(private.hotel_tool_roles('create_work_order'), ','), 'owner,manager,front_desk,housekeeping');
select t.eq('create_work_order: approver roles', array_to_string(private.hotel_tool_approvers('create_work_order'), ','), 'owner,manager,front_desk,housekeeping');
select t.eq('assign_work_order: proposer roles', array_to_string(private.hotel_tool_roles('assign_work_order'), ','), 'owner,manager');
select t.eq('assign_work_order: approver roles', array_to_string(private.hotel_tool_approvers('assign_work_order'), ','), 'owner,manager');
select t.eq('update_work_order_status: proposer roles', array_to_string(private.hotel_tool_roles('update_work_order_status'), ','), 'owner,manager,front_desk,housekeeping');
select t.eq('update_work_order_status: approver roles', array_to_string(private.hotel_tool_approvers('update_work_order_status'), ','), 'owner,manager,front_desk,housekeeping');
select t.eq('record_inventory_movement: proposer roles', array_to_string(private.hotel_tool_roles('record_inventory_movement'), ','), 'owner,manager,housekeeping');
select t.eq('record_inventory_movement: approver roles', array_to_string(private.hotel_tool_approvers('record_inventory_movement'), ','), 'owner,manager,housekeeping');
select t.eq('create_shift: proposer roles', array_to_string(private.hotel_tool_roles('create_shift'), ','), 'owner,manager');
select t.eq('create_shift: approver roles', array_to_string(private.hotel_tool_approvers('create_shift'), ','), 'owner,manager');
select t.eq('cancel_shift: proposer roles', array_to_string(private.hotel_tool_roles('cancel_shift'), ','), 'owner,manager');
select t.eq('cancel_shift: approver roles', array_to_string(private.hotel_tool_approvers('cancel_shift'), ','), 'owner,manager');
select t.ok('adjust_folio and record_refund are in no map', private.hotel_tool_roles('adjust_folio') is null and private.hotel_tool_approvers('adjust_folio') is null
  and private.hotel_tool_roles('record_refund') is null and private.hotel_tool_approvers('record_refund') is null);
select t.ok('read tools and unknown names are in no map', private.hotel_tool_roles('list_work_orders') is null and private.hotel_tool_approvers('get_analytics_report') is null
  and private.hotel_tool_roles('run_sql') is null);
select t.ok('the viewer and accountant roles appear in no new approver or proposer list', not exists (
  select 1 from unnest(array['create_work_order','assign_work_order','update_work_order_status','record_inventory_movement','create_shift','cancel_shift']) n
  where 'viewer' = any (private.hotel_tool_roles(n) || private.hotel_tool_approvers(n)) or 'accountant' = any (private.hotel_tool_roles(n) || private.hotel_tool_approvers(n))));
select t.ok('the proposals check constraint lists exactly 16 tools', (select array_length(string_to_array(regexp_replace(pg_get_constraintdef(oid), '^.*ARRAY\[|\].*$', '', 'g'), ','), 1)
  from pg_constraint where conname = 'hotel_agent_proposals_tool_check') = 16);

-- ================================================================== 2. who may have the agent propose each tool
select t.as_user(t.u(1));
insert into ctx values ('conv_owner', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(5));
insert into ctx values ('conv_manager', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(2));
insert into ctx values ('conv_front_desk', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(4));
insert into ctx values ('conv_housekeeping', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(6));
insert into ctx values ('conv_accountant', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(3));
insert into ctx values ('conv_viewer', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'maintenance')::text);
select t.as_user(t.u(1));
select t.ok('owner may have the agent propose create_work_order', t.prop('conv_owner', 'create_work_order', '{}'::jsonb) is not null);
select t.as_user(t.u(5));
select t.ok('manager may have the agent propose create_work_order', t.prop('conv_manager', 'create_work_order', '{}'::jsonb) is not null);
select t.as_user(t.u(2));
select t.ok('front_desk may have the agent propose create_work_order', t.prop('conv_front_desk', 'create_work_order', '{}'::jsonb) is not null);
select t.as_user(t.u(4));
select t.ok('housekeeping may have the agent propose create_work_order', t.prop('conv_housekeeping', 'create_work_order', '{}'::jsonb) is not null);
select t.as_user(t.u(6));
select t.throws('accountant cannot propose create_work_order', $$select t.prop('conv_accountant', 'create_work_order', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot propose create_work_order', $$select t.prop('conv_viewer', 'create_work_order', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(1));
select t.ok('owner may have the agent propose assign_work_order', t.prop('conv_owner', 'assign_work_order', '{}'::jsonb) is not null);
select t.as_user(t.u(5));
select t.ok('manager may have the agent propose assign_work_order', t.prop('conv_manager', 'assign_work_order', '{}'::jsonb) is not null);
select t.as_user(t.u(2));
select t.throws('front_desk cannot propose assign_work_order', $$select t.prop('conv_front_desk', 'assign_work_order', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot propose assign_work_order', $$select t.prop('conv_housekeeping', 'assign_work_order', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot propose assign_work_order', $$select t.prop('conv_accountant', 'assign_work_order', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot propose assign_work_order', $$select t.prop('conv_viewer', 'assign_work_order', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(1));
select t.ok('owner may have the agent propose update_work_order_status', t.prop('conv_owner', 'update_work_order_status', '{}'::jsonb) is not null);
select t.as_user(t.u(5));
select t.ok('manager may have the agent propose update_work_order_status', t.prop('conv_manager', 'update_work_order_status', '{}'::jsonb) is not null);
select t.as_user(t.u(2));
select t.ok('front_desk may have the agent propose update_work_order_status', t.prop('conv_front_desk', 'update_work_order_status', '{}'::jsonb) is not null);
select t.as_user(t.u(4));
select t.ok('housekeeping may have the agent propose update_work_order_status', t.prop('conv_housekeeping', 'update_work_order_status', '{}'::jsonb) is not null);
select t.as_user(t.u(6));
select t.throws('accountant cannot propose update_work_order_status', $$select t.prop('conv_accountant', 'update_work_order_status', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot propose update_work_order_status', $$select t.prop('conv_viewer', 'update_work_order_status', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(1));
select t.ok('owner may have the agent propose record_inventory_movement', t.prop('conv_owner', 'record_inventory_movement', '{}'::jsonb) is not null);
select t.as_user(t.u(5));
select t.ok('manager may have the agent propose record_inventory_movement', t.prop('conv_manager', 'record_inventory_movement', '{}'::jsonb) is not null);
select t.as_user(t.u(2));
select t.throws('front_desk cannot propose record_inventory_movement', $$select t.prop('conv_front_desk', 'record_inventory_movement', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.ok('housekeeping may have the agent propose record_inventory_movement', t.prop('conv_housekeeping', 'record_inventory_movement', '{}'::jsonb) is not null);
select t.as_user(t.u(6));
select t.throws('accountant cannot propose record_inventory_movement', $$select t.prop('conv_accountant', 'record_inventory_movement', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot propose record_inventory_movement', $$select t.prop('conv_viewer', 'record_inventory_movement', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(1));
select t.ok('owner may have the agent propose create_shift', t.prop('conv_owner', 'create_shift', '{}'::jsonb) is not null);
select t.as_user(t.u(5));
select t.ok('manager may have the agent propose create_shift', t.prop('conv_manager', 'create_shift', '{}'::jsonb) is not null);
select t.as_user(t.u(2));
select t.throws('front_desk cannot propose create_shift', $$select t.prop('conv_front_desk', 'create_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot propose create_shift', $$select t.prop('conv_housekeeping', 'create_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot propose create_shift', $$select t.prop('conv_accountant', 'create_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot propose create_shift', $$select t.prop('conv_viewer', 'create_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(1));
select t.ok('owner may have the agent propose cancel_shift', t.prop('conv_owner', 'cancel_shift', '{}'::jsonb) is not null);
select t.as_user(t.u(5));
select t.ok('manager may have the agent propose cancel_shift', t.prop('conv_manager', 'cancel_shift', '{}'::jsonb) is not null);
select t.as_user(t.u(2));
select t.throws('front_desk cannot propose cancel_shift', $$select t.prop('conv_front_desk', 'cancel_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot propose cancel_shift', $$select t.prop('conv_housekeeping', 'cancel_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot propose cancel_shift', $$select t.prop('conv_accountant', 'cancel_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot propose cancel_shift', $$select t.prop('conv_viewer', 'cancel_shift', '{}'::jsonb)$$, 'insufficient privileges');
select t.as_user(t.u(1));
select t.throws('owner cannot propose a tool outside the 16 (adjust_folio)', $$select t.prop('conv_owner', 'adjust_folio', '{}'::jsonb)$$, 'tool cannot be proposed by an agent');
select t.throws('owner cannot propose a read tool', $$select t.prop('conv_owner', 'list_work_orders', '{}'::jsonb)$$, 'tool cannot be proposed by an agent');
select t.throws('owner cannot propose an invented tool', $$select t.prop('conv_owner', 'run_sql', '{}'::jsonb)$$, 'tool cannot be proposed by an agent');
select t.as_user(t.u(7));
insert into ctx values ('conv_b', public.create_hotel_agent_conversation(t.u(200), t.u(201), 'maintenance')::text);
select t.throws('cross-tenant: owner of org B cannot use a conversation of org A', $$select t.prop('conv_owner', 'create_shift', '{}'::jsonb)$$, 'conversation not found');
select t.ok('owner of org B may propose in its own organization', t.prop('conv_b', 'create_shift', '{}'::jsonb) is not null);

-- ================================================================== 3. who may approve each tool (the real approve function, one shared proposal per tool)
select t.as_user(t.u(1));
insert into ctx values ('ap_create_work_order', t.prop('conv_owner', 'create_work_order', '{"marker": "approval-test"}'::jsonb)::text);
insert into ctx values ('sha_create_work_order', t.sha((select v::uuid from ctx where k = 'ap_create_work_order')));
select t.as_user(t.u(1));
select t.ok('owner may approve create_work_order', private.can_approve_hotel_tool(t.u(100), 'create_work_order'));
select t.as_user(t.u(5));
select t.ok('manager may approve create_work_order', private.can_approve_hotel_tool(t.u(100), 'create_work_order'));
select t.as_user(t.u(2));
select t.ok('front_desk may approve create_work_order', private.can_approve_hotel_tool(t.u(100), 'create_work_order'));
select t.as_user(t.u(4));
select t.ok('housekeeping may approve create_work_order', private.can_approve_hotel_tool(t.u(100), 'create_work_order'));
select t.as_user(t.u(6));
select t.throws('accountant cannot approve create_work_order', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_work_order'), (select v from ctx where k = 'sha_create_work_order'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot approve create_work_order', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_work_order'), (select v from ctx where k = 'sha_create_work_order'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: owner of org B cannot approve create_work_order of org A', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_work_order'), (select v from ctx where k = 'sha_create_work_order'))$$, 'proposal not found');
select t.as_user(t.u(1));
insert into ctx values ('ap_assign_work_order', t.prop('conv_owner', 'assign_work_order', '{"marker": "approval-test"}'::jsonb)::text);
insert into ctx values ('sha_assign_work_order', t.sha((select v::uuid from ctx where k = 'ap_assign_work_order')));
select t.as_user(t.u(1));
select t.ok('owner may approve assign_work_order', private.can_approve_hotel_tool(t.u(100), 'assign_work_order'));
select t.as_user(t.u(5));
select t.ok('manager may approve assign_work_order', private.can_approve_hotel_tool(t.u(100), 'assign_work_order'));
select t.as_user(t.u(2));
select t.throws('front_desk cannot approve assign_work_order', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_assign_work_order'), (select v from ctx where k = 'sha_assign_work_order'))$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot approve assign_work_order', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_assign_work_order'), (select v from ctx where k = 'sha_assign_work_order'))$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot approve assign_work_order', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_assign_work_order'), (select v from ctx where k = 'sha_assign_work_order'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot approve assign_work_order', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_assign_work_order'), (select v from ctx where k = 'sha_assign_work_order'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: owner of org B cannot approve assign_work_order of org A', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_assign_work_order'), (select v from ctx where k = 'sha_assign_work_order'))$$, 'proposal not found');
select t.as_user(t.u(1));
insert into ctx values ('ap_update_work_order_status', t.prop('conv_owner', 'update_work_order_status', '{"marker": "approval-test"}'::jsonb)::text);
insert into ctx values ('sha_update_work_order_status', t.sha((select v::uuid from ctx where k = 'ap_update_work_order_status')));
select t.as_user(t.u(1));
select t.ok('owner may approve update_work_order_status', private.can_approve_hotel_tool(t.u(100), 'update_work_order_status'));
select t.as_user(t.u(5));
select t.ok('manager may approve update_work_order_status', private.can_approve_hotel_tool(t.u(100), 'update_work_order_status'));
select t.as_user(t.u(2));
select t.ok('front_desk may approve update_work_order_status', private.can_approve_hotel_tool(t.u(100), 'update_work_order_status'));
select t.as_user(t.u(4));
select t.ok('housekeeping may approve update_work_order_status', private.can_approve_hotel_tool(t.u(100), 'update_work_order_status'));
select t.as_user(t.u(6));
select t.throws('accountant cannot approve update_work_order_status', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_update_work_order_status'), (select v from ctx where k = 'sha_update_work_order_status'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot approve update_work_order_status', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_update_work_order_status'), (select v from ctx where k = 'sha_update_work_order_status'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: owner of org B cannot approve update_work_order_status of org A', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_update_work_order_status'), (select v from ctx where k = 'sha_update_work_order_status'))$$, 'proposal not found');
select t.as_user(t.u(1));
insert into ctx values ('ap_record_inventory_movement', t.prop('conv_owner', 'record_inventory_movement', '{"marker": "approval-test"}'::jsonb)::text);
insert into ctx values ('sha_record_inventory_movement', t.sha((select v::uuid from ctx where k = 'ap_record_inventory_movement')));
select t.as_user(t.u(1));
select t.ok('owner may approve record_inventory_movement', private.can_approve_hotel_tool(t.u(100), 'record_inventory_movement'));
select t.as_user(t.u(5));
select t.ok('manager may approve record_inventory_movement', private.can_approve_hotel_tool(t.u(100), 'record_inventory_movement'));
select t.as_user(t.u(2));
select t.throws('front_desk cannot approve record_inventory_movement', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_record_inventory_movement'), (select v from ctx where k = 'sha_record_inventory_movement'))$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.ok('housekeeping may approve record_inventory_movement', private.can_approve_hotel_tool(t.u(100), 'record_inventory_movement'));
select t.as_user(t.u(6));
select t.throws('accountant cannot approve record_inventory_movement', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_record_inventory_movement'), (select v from ctx where k = 'sha_record_inventory_movement'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot approve record_inventory_movement', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_record_inventory_movement'), (select v from ctx where k = 'sha_record_inventory_movement'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: owner of org B cannot approve record_inventory_movement of org A', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_record_inventory_movement'), (select v from ctx where k = 'sha_record_inventory_movement'))$$, 'proposal not found');
select t.as_user(t.u(1));
insert into ctx values ('ap_create_shift', t.prop('conv_owner', 'create_shift', '{"marker": "approval-test"}'::jsonb)::text);
insert into ctx values ('sha_create_shift', t.sha((select v::uuid from ctx where k = 'ap_create_shift')));
select t.as_user(t.u(1));
select t.ok('owner may approve create_shift', private.can_approve_hotel_tool(t.u(100), 'create_shift'));
select t.as_user(t.u(5));
select t.ok('manager may approve create_shift', private.can_approve_hotel_tool(t.u(100), 'create_shift'));
select t.as_user(t.u(2));
select t.throws('front_desk cannot approve create_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_shift'), (select v from ctx where k = 'sha_create_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot approve create_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_shift'), (select v from ctx where k = 'sha_create_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot approve create_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_shift'), (select v from ctx where k = 'sha_create_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot approve create_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_shift'), (select v from ctx where k = 'sha_create_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: owner of org B cannot approve create_shift of org A', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_create_shift'), (select v from ctx where k = 'sha_create_shift'))$$, 'proposal not found');
select t.as_user(t.u(1));
insert into ctx values ('ap_cancel_shift', t.prop('conv_owner', 'cancel_shift', '{"marker": "approval-test"}'::jsonb)::text);
insert into ctx values ('sha_cancel_shift', t.sha((select v::uuid from ctx where k = 'ap_cancel_shift')));
select t.as_user(t.u(1));
select t.ok('owner may approve cancel_shift', private.can_approve_hotel_tool(t.u(100), 'cancel_shift'));
select t.as_user(t.u(5));
select t.ok('manager may approve cancel_shift', private.can_approve_hotel_tool(t.u(100), 'cancel_shift'));
select t.as_user(t.u(2));
select t.throws('front_desk cannot approve cancel_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_cancel_shift'), (select v from ctx where k = 'sha_cancel_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot approve cancel_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_cancel_shift'), (select v from ctx where k = 'sha_cancel_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.throws('accountant cannot approve cancel_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_cancel_shift'), (select v from ctx where k = 'sha_cancel_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot approve cancel_shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_cancel_shift'), (select v from ctx where k = 'sha_cancel_shift'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: owner of org B cannot approve cancel_shift of org A', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'ap_cancel_shift'), (select v from ctx where k = 'sha_cancel_shift'))$$, 'proposal not found');
select t.as_user(t.u(1));
select t.q_eq('refused approvals do not consume proposals', $$select count(*)::text from public.hotel_agent_proposals where status = 'pending' and args @> '{"marker": "approval-test"}'$$, '6');

-- ================================================================== 4. approval then execution as the approver (hash-bound, single use)
select t.as_user(t.u(5));  -- manager approves create_shift, then the RPC runs as the manager
insert into ctx values ('shift_args', jsonb_build_object('staff_user_id', t.u(4), 'department', 'housekeeping', 'shift_date', t.d(3), 'starts_at', '07:00', 'ends_at', '15:00')::text);
insert into ctx values ('pshift', t.prop('conv_manager', 'create_shift', (select v::jsonb from ctx where k = 'shift_args'))::text);
insert into ctx values ('shift_sha', t.sha((select v::uuid from ctx where k = 'pshift')));
select t.throws('a wrong hash does not approve the shift', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'pshift'), repeat('0', 64))$$, 'approval does not match the proposal');
select t.ok('manager approves with the right hash', (public.approve_hotel_proposal((select v::uuid from ctx where k = 'pshift'), (select v from ctx where k = 'shift_sha')))->>'status' = 'approved');
select t.throws('the approval is single use', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'pshift'), (select v from ctx where k = 'shift_sha'))$$, 'proposal is not pending');
select public.create_shift(t.u(101), t.u(4), 'housekeeping', t.d(3), '07:00', '15:00') as shift_id \gset
select t.ok('the approved args run as the approver and create the shift', :'shift_id' is not null);
select t.ok('the approver may record the result', (public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'pshift'), 'executed', '{"ok":true}'))->>'status' = 'executed');
select t.as_user(t.u(4));

-- housekeeping cannot take a room out of order through an agent: since migration 20261220000003 it cannot even approve that proposal
select t.as_user(t.u(4));
insert into ctx values ('pooo', t.prop('conv_housekeeping', 'update_room_status', jsonb_build_object('room_id', t.u(121), 'status', 'out_of_order', 'reason', 'Cracked window'))::text);
insert into ctx values ('pooo_sha', t.sha((select v::uuid from ctx where k = 'pooo')));
select t.throws('housekeeping cannot approve its own out_of_order room proposal (argument-aware approvers)', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'pooo'), (select v from ctx where k = 'pooo_sha'))$$, 'insufficient privileges');
select t.throws('and the RPC, running as housekeeping, still refuses out_of_order', $$select public.update_room_status(t.u(121), 'out_of_order', 'Cracked window')$$, 'insufficient privileges');
select t.throws('and out_of_service as well', $$select public.update_room_status(t.u(121), 'out_of_service', 'Cracked window')$$, 'insufficient privileges');
select t.throws('and a work order cannot take the room out of order for housekeeping either', $$select public.create_work_order(t.u(101), t.u(121), 'Cracked window', null, 'safety', 'high', true)$$, 'insufficient privileges');
select t.as_user(t.u(5));
select t.ok('a manager can approve it', (public.approve_hotel_proposal((select v::uuid from ctx where k = 'pooo'), (select v from ctx where k = 'pooo_sha')))->>'status' = 'approved');
select t.as_admin();
select t.q_eq('the room stayed available until the manager runs it', $$select status from public.rooms where id = t.u(121)$$, 'available');
select t.as_user(t.u(5));
select t.ok('a manager can take the room out of order through an approved proposal', public.update_room_status(t.u(121), 'out_of_order', 'Cracked window') = 'out_of_order');

-- front_desk and housekeeping may approve a work order status change, but the RPC limits them to their own orders
select t.as_user(t.u(1));
select public.create_work_order(t.u(101), t.u(122), 'Loose handle', null, 'furniture', 'low') as wo \gset
select t.as_user(t.u(4));
select t.throws('housekeeping approving a status change of an order it neither reported nor holds is refused by the RPC', format($$select public.update_work_order_status(%L, 'in_progress')$$, :'wo'), 'insufficient privileges');
select t.as_user(t.u(5));
select t.ok('the manager approver can move it', (public.update_work_order_status(:'wo', 'in_progress'))->>'status' = 'in_progress');
select t.as_user(t.u(7));
select t.throws('cross-tenant: another organization cannot run the approved args (work order)', format($$select public.update_work_order_status(%L, 'resolved')$$, :'wo'), 'work order not found');
select t.throws('cross-tenant: another organization cannot assign it', format($$select public.assign_work_order(%L, null)$$, :'wo'), 'work order not found');
select t.throws('cross-tenant: another organization cannot cancel a shift', format($$select public.cancel_shift(%L)$$, :'shift_id'), 'shift not found');

-- inventory: the proposal id is the idempotency key; housekeeping can only record usage
select t.as_user(t.u(5));
select public.create_inventory_item(t.u(101), 'TWL-01', 'Bath towel', 'each', 'linen', 20, 100) as item \gset
select public.record_inventory_movement(:'item', 50, 'receipt') as r0 \gset
insert into ctx values ('pmv', t.prop('conv_manager', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -5, 'reason', 'usage'))::text);
insert into ctx values ('pmv_sha', t.sha((select v::uuid from ctx where k = 'pmv')));
select t.ok('manager approves the stock proposal', (public.approve_hotel_proposal((select v::uuid from ctx where k = 'pmv'), (select v from ctx where k = 'pmv_sha')))->>'status' = 'approved');
select t.eq('first run with the proposal key is not a replay', (public.record_inventory_movement(:'item', -5, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'pmv')))->>'replayed', 'false');
select t.eq('a second run with the same key is a replay and moves no stock', (public.record_inventory_movement(:'item', -5, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'pmv')))->>'on_hand', '45');
select t.as_user(t.u(4));
insert into ctx values ('pmv_hk', t.prop('conv_housekeeping', 'record_inventory_movement', jsonb_build_object('item_id', :'item', 'delta', -2, 'reason', 'usage'))::text);
insert into ctx values ('pmv_hk_sha', t.sha((select v::uuid from ctx where k = 'pmv_hk')));
select t.ok('housekeeping approves its own usage proposal', (public.approve_hotel_proposal((select v::uuid from ctx where k = 'pmv_hk'), (select v from ctx where k = 'pmv_hk_sha')))->>'status' = 'approved');
select t.ok('housekeeping may record usage', (public.record_inventory_movement(:'item', -2, 'usage', null, null, 'hotel-proposal:' || (select v from ctx where k = 'pmv_hk')))->>'on_hand' = '43');
select t.throws('housekeeping cannot record a receipt through an approved proposal', format($$select public.record_inventory_movement(%L, 5, 'receipt')$$, :'item'), 'insufficient privileges');
select t.throws('housekeeping cannot record a count correction', format($$select public.record_inventory_movement(%L, -3, 'count')$$, :'item'), 'insufficient privileges');
select t.as_user(t.u(2));
select t.throws('front_desk cannot record stock movements at all', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'item'), 'insufficient privileges');
select t.as_user(t.u(3));
select t.throws('viewer cannot record stock movements', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'item'), 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('cross-tenant: another organization cannot record stock', format($$select public.record_inventory_movement(%L, -1, 'usage')$$, :'item'), 'inventory item not found');

-- ================================================================== 5. the proposal allow-list in the table
select t.as_admin();
insert into public.hotel_agent_proposals (organization_id, property_id, conversation_id, agent_id, tool, args, args_sha256, summary, created_by)
  values (t.u(100), t.u(101), (select v::uuid from ctx where k = 'conv_owner'), 'maintenance', 'cancel_shift', '{}', repeat('a', 64), 's', t.u(1));
select t.q_eq('a direct insert of a new tool is accepted by the constraint (admin, bypasses RLS)', $$select count(*)::text from public.hotel_agent_proposals where agent_id = 'maintenance' and tool = 'cancel_shift' and args_sha256 = repeat('a', 64)$$, '1');
select t.throws('a direct insert of adjust_folio is refused by the constraint', $$insert into public.hotel_agent_proposals (organization_id, property_id, conversation_id, agent_id, tool, args, args_sha256, summary, created_by)
  values (t.u(100), t.u(101), (select v::uuid from ctx where k = 'conv_owner'), 'billing', 'adjust_folio', '{}', repeat('a', 64), 's', t.u(1))$$, '%violates check constraint%');
select t.throws('a direct insert of a read tool is refused by the constraint', $$insert into public.hotel_agent_proposals (organization_id, property_id, conversation_id, agent_id, tool, args, args_sha256, summary, created_by)
  values (t.u(100), t.u(101), (select v::uuid from ctx where k = 'conv_owner'), 'analytics', 'get_analytics_report', '{}', repeat('a', 64), 's', t.u(1))$$, '%violates check constraint%');
select t.as_anon();
select t.throws('anon cannot call the role map', $$select private.hotel_tool_roles('create_shift')$$, 'permission denied%');
rollback;
