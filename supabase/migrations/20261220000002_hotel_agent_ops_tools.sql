-- HotelSync Phase 10 / migration 20261220000002: hotel operations agent tools for the operations expansion (ADR-017 s7).
-- Author: Alex (full-stack-engineer, runtime instance). Review required: Vera (security), Quinn (QA).
-- The applied migration 20261217000001 is NOT edited. This one re-creates the two fixed role maps and the proposal
-- tool allow-list with the six new WRITE tools. All ten existing entries are kept exactly as they were.
--   * proposer roles   = private.hotel_tool_roles (who may have the agent propose the tool)
--   * approver roles   = private.hotel_tool_approvers (who may approve; the RPC then runs as the approver and checks its own role rules)
-- New write tools and the roles the underlying RPC itself accepts (docs/DATABASE.md role matrix):
--   create_work_order          owner, manager, front_desk, housekeeping (the agent never passes the take-room-out-of-order flag)
--   assign_work_order          owner, manager
--   update_work_order_status   owner, manager, front_desk, housekeeping (front_desk and housekeeping: own orders only, checked by the RPC)
--   record_inventory_movement  owner, manager, housekeeping (housekeeping: usage only, checked by the RPC)
--   create_shift, cancel_shift owner, manager
-- Read tools need no entry here: they run directly as the user under RLS and the RPC role checks.
-- adjust_folio and record_refund stay impossible: they are not in the maps and not in the check constraint.

create or replace function private.hotel_tool_roles(p_tool text) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select case p_tool
    when 'create_reservation' then array['owner','manager','front_desk']
    when 'cancel_reservation' then array['owner','manager','front_desk']
    when 'mark_no_show' then array['owner','manager','front_desk']
    when 'assign_room' then array['owner','manager','front_desk']
    when 'check_in' then array['owner','manager','front_desk']
    when 'check_out' then array['owner','manager','front_desk']
    when 'post_charge' then array['owner','manager','front_desk','accountant']
    when 'record_payment' then array['owner','manager','front_desk','accountant']
    when 'update_room_status' then array['owner','manager','front_desk','housekeeping']
    when 'complete_housekeeping_task' then array['owner','manager','front_desk','housekeeping']
    when 'create_work_order' then array['owner','manager','front_desk','housekeeping']
    when 'assign_work_order' then array['owner','manager']
    when 'update_work_order_status' then array['owner','manager','front_desk','housekeeping']
    when 'record_inventory_movement' then array['owner','manager','housekeeping']
    when 'create_shift' then array['owner','manager']
    when 'cancel_shift' then array['owner','manager']
    else null end;
$$;

create or replace function private.hotel_tool_approvers(p_tool text) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select case p_tool
    when 'create_reservation' then array['owner','manager','front_desk']
    when 'cancel_reservation' then array['owner','manager','front_desk']
    when 'mark_no_show' then array['owner','manager','front_desk']
    when 'assign_room' then array['owner','manager','front_desk']
    when 'check_in' then array['owner','manager','front_desk']
    when 'check_out' then array['owner','manager','front_desk']
    when 'post_charge' then array['owner','manager','front_desk','accountant']
    when 'record_payment' then array['owner','manager','accountant']
    when 'update_room_status' then array['owner','manager','front_desk','housekeeping']
    when 'complete_housekeeping_task' then array['owner','manager','front_desk','housekeeping']
    when 'create_work_order' then array['owner','manager','front_desk','housekeeping']
    when 'assign_work_order' then array['owner','manager']
    when 'update_work_order_status' then array['owner','manager','front_desk','housekeeping']
    when 'record_inventory_movement' then array['owner','manager','housekeeping']
    when 'create_shift' then array['owner','manager']
    when 'cancel_shift' then array['owner','manager']
    else null end;
$$;

-- create or replace keeps the existing grants; they are repeated so this file is self-contained.
revoke all on function private.hotel_tool_roles(text) from public, anon;
grant execute on function private.hotel_tool_roles(text) to authenticated;
revoke all on function private.hotel_tool_approvers(text) from public, anon;
grant execute on function private.hotel_tool_approvers(text) to authenticated;

-- A proposal can only carry one of the 16 agent write tools (10 existing + 6 operations tools).
alter table public.hotel_agent_proposals drop constraint hotel_agent_proposals_tool_check;
alter table public.hotel_agent_proposals add constraint hotel_agent_proposals_tool_check check (tool in (
  'create_reservation', 'cancel_reservation', 'mark_no_show', 'assign_room', 'check_in', 'check_out', 'post_charge',
  'record_payment', 'update_room_status', 'complete_housekeeping_task',
  'create_work_order', 'assign_work_order', 'update_work_order_status', 'record_inventory_movement', 'create_shift', 'cancel_shift'));
