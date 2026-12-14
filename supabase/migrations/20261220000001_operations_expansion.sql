-- HotelSync Phase 10 / migration: free in-app operations expansion (owner decision 2026-12-14).
--   1. maintenance work orders        2. inventory items + append-only movement ledger
--   3. staff shifts                   4. occupancy forecast (deterministic, no ML)
--   5. analytics report
-- Pattern (ADR-011): public SECURITY INVOKER wrapper -> private SECURITY DEFINER *_impl with search_path = ''.
-- New tables: RLS on, clients get SELECT only. Every write goes through an RPC and writes an audit_logs row.
-- Error codes: 28000 auth, P0002 not found, 42501 insufficient privileges, 22023 invalid input, P0001 business rule.
-- Money is integer minor units, dates are date-only business dates, timestamps are UTC.
-- None of the new tables holds guest personal data.

-- ================================================================== 1. maintenance work orders
create table public.maintenance_work_orders (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  room_id         uuid,
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  description     text check (description is null or char_length(description) <= 2000),
  category        text not null check (category in ('plumbing','electrical','hvac','furniture','appliance','safety','cleaning','other')),
  priority        text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status          text not null default 'open' check (status in ('open','in_progress','on_hold','resolved','cancelled')),
  reported_by     uuid not null,
  assigned_to     uuid,
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  check ((status = 'resolved') = (resolved_at is not null)),
  -- Never store a card number: reject any run of 13+ digits (optionally separated) in free-text fields.
  constraint work_orders_no_card_number check (
    title !~ '(\d[ -]?){13,}'
    and coalesce(description, '') !~ '(\d[ -]?){13,}'
    and coalesce(resolution_note, '') !~ '(\d[ -]?){13,}'),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  -- MATCH SIMPLE: not enforced while room_id is null, enforced (same property) once a room is given.
  foreign key (room_id, property_id) references public.rooms (id, property_id),
  -- The assignee must be a member of the same organization. Removing the member clears only assigned_to.
  foreign key (organization_id, assigned_to) references public.organization_members (organization_id, user_id)
    on delete set null (assigned_to)
);
create index work_orders_org_idx on public.maintenance_work_orders (organization_id);
create index work_orders_property_status_idx on public.maintenance_work_orders (property_id, status);
create index work_orders_room_idx on public.maintenance_work_orders (room_id, property_id) where room_id is not null;
create index work_orders_assignee_idx on public.maintenance_work_orders (assigned_to) where assigned_to is not null;
create index work_orders_reporter_idx on public.maintenance_work_orders (reported_by);
create trigger work_orders_touch before update on public.maintenance_work_orders
  for each row execute function private.touch_updated_at();

-- Explicit transition table. resolved and cancelled are terminal.
create function private.work_order_transition_ok(p_from text, p_to text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select (p_from, p_to) in (
    ('open','in_progress'), ('open','on_hold'), ('open','cancelled'),
    ('in_progress','on_hold'), ('in_progress','resolved'),
    ('on_hold','in_progress'), ('on_hold','cancelled'));
$$;
revoke all on function private.work_order_transition_ok(text, text) from public, anon, authenticated;

create function private.guard_work_order_transition() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status <> old.status and not private.work_order_transition_ok(old.status, new.status) then
    raise exception 'illegal work order status transition' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.guard_work_order_transition() from public, anon, authenticated;
create trigger work_orders_guard_transition before update of status on public.maintenance_work_orders
  for each row execute function private.guard_work_order_transition();

alter table public.maintenance_work_orders enable row level security;
revoke all on public.maintenance_work_orders from anon, authenticated;
grant select on public.maintenance_work_orders to authenticated;
create policy work_orders_select on public.maintenance_work_orders for select to authenticated
  using ((select private.is_org_member(organization_id)));

-- ---- create_work_order
create function private.create_work_order_impl(
  p_property_id uuid, p_room_id uuid, p_title text, p_description text, p_category text, p_priority text,
  p_take_room_out_of_order boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_auth();
  v_org   uuid;
  v_role  text;
  v_title text := btrim(coalesce(p_title, ''));
  v_desc  text := nullif(btrim(coalesce(p_description, '')), '');
  v_take  boolean := coalesce(p_take_room_out_of_order, false);
  rm      public.rooms;
  v_id    uuid;
begin
  select p.organization_id into v_org from public.properties p where p.id = p_property_id;
  v_role := private.authorize(v_org, array['owner','manager','front_desk','housekeeping'], 'property not found');
  if char_length(v_title) not between 1 and 120 then
    raise exception 'title must be 1-120 characters' using errcode = '22023';
  end if;
  if v_desc is not null and char_length(v_desc) > 2000 then
    raise exception 'description must be at most 2000 characters' using errcode = '22023';
  end if;
  if private.looks_like_card_number(v_title) or private.looks_like_card_number(v_desc) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  if p_category is null or p_category not in ('plumbing','electrical','hvac','furniture','appliance','safety','cleaning','other') then
    raise exception 'invalid work order category' using errcode = '22023';
  end if;
  if p_priority is null or p_priority not in ('low','normal','high','urgent') then
    raise exception 'invalid work order priority' using errcode = '22023';
  end if;
  if p_room_id is not null then
    select * into rm from public.rooms r where r.id = p_room_id and r.property_id = p_property_id for update;
    if not found then
      raise exception 'room not found' using errcode = 'P0002';
    end if;
  end if;
  if v_take then
    -- Housekeeping may not take rooms out of order (same rule as update_room_status).
    if v_role = 'housekeeping' then
      raise exception 'insufficient privileges' using errcode = '42501';
    end if;
    if p_room_id is null then
      raise exception 'a room is required to take it out of order' using errcode = '22023';
    end if;
    if rm.status = 'occupied' then
      raise exception 'room is occupied; cannot take it out of order' using errcode = 'P0001';
    end if;
  end if;

  insert into public.maintenance_work_orders (organization_id, property_id, room_id, title, description, category, priority, reported_by)
  values (v_org, p_property_id, p_room_id, v_title, v_desc, p_category, p_priority, v_uid)
  returning id into v_id;
  perform private.write_audit(v_org, v_uid, 'work_order.created', 'work_order', v_id,
    jsonb_build_object('property_id', p_property_id, 'room_id', p_room_id, 'category', p_category,
                       'priority', p_priority, 'take_room_out_of_order', v_take));

  if v_take and rm.status not in ('out_of_order','out_of_service') then
    update public.rooms set status = 'out_of_order' where id = rm.id;
    perform private.write_audit(v_org, v_uid, 'room.status_changed', 'room', rm.id,
      jsonb_build_object('property_id', p_property_id, 'from', rm.status, 'to', 'out_of_order',
                         'reason', 'Work order: ' || left(v_title, 150), 'work_order_id', v_id));
  end if;
  return v_id;
end $$;
revoke all on function private.create_work_order_impl(uuid, uuid, text, text, text, text, boolean) from public, anon;
grant execute on function private.create_work_order_impl(uuid, uuid, text, text, text, text, boolean) to authenticated;
create function public.create_work_order(p_property_id uuid, p_room_id uuid, p_title text, p_description text,
                                         p_category text, p_priority text, p_take_room_out_of_order boolean default false)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_work_order_impl(p_property_id, p_room_id, p_title, p_description, p_category, p_priority, p_take_room_out_of_order);
$$;
revoke all on function public.create_work_order(uuid, uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.create_work_order(uuid, uuid, text, text, text, text, boolean) to authenticated;

-- ---- assign_work_order (owner, manager). A null assignee clears the assignment.
create function private.assign_work_order_impl(p_id uuid, p_assignee uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  wo    public.maintenance_work_orders;
begin
  select * into wo from public.maintenance_work_orders w where w.id = p_id for update;
  perform private.authorize(wo.organization_id, array['owner','manager'], 'work order not found');
  if wo.status in ('resolved','cancelled') then
    raise exception 'work order is closed' using errcode = 'P0001';
  end if;
  if p_assignee is not null and not exists (
       select 1 from public.organization_members m
       where m.organization_id = wo.organization_id and m.user_id = p_assignee
         and m.role in ('owner','manager','front_desk','housekeeping')) then
    raise exception 'assignee is not eligible' using errcode = '22023';
  end if;
  update public.maintenance_work_orders set assigned_to = p_assignee where id = wo.id;
  perform private.write_audit(wo.organization_id, v_uid, 'work_order.assigned', 'work_order', wo.id,
    jsonb_build_object('property_id', wo.property_id, 'from', wo.assigned_to, 'to', p_assignee));
end $$;
revoke all on function private.assign_work_order_impl(uuid, uuid) from public, anon;
grant execute on function private.assign_work_order_impl(uuid, uuid) to authenticated;
create function public.assign_work_order(p_id uuid, p_assignee uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.assign_work_order_impl(p_id, p_assignee);
$$;
revoke all on function public.assign_work_order(uuid, uuid) from public, anon;
grant execute on function public.assign_work_order(uuid, uuid) to authenticated;

-- ---- update_work_order_status
-- owner/manager: any work order. front_desk/housekeeping: only orders assigned to or reported by the caller.
-- Resolving or cancelling never changes the room: a person returns it to service with update_room_status.
create function private.update_work_order_status_impl(p_id uuid, p_status text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_auth();
  wo      public.maintenance_work_orders;
  rm      public.rooms;
  v_role  text;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_hint  text;
  v_other int := 0;
begin
  select * into wo from public.maintenance_work_orders w where w.id = p_id for update;
  v_role := private.authorize(wo.organization_id, array['owner','manager','front_desk','housekeeping'], 'work order not found');
  if v_role in ('front_desk','housekeeping')
     and wo.assigned_to is distinct from v_uid and wo.reported_by is distinct from v_uid then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('in_progress','on_hold','resolved','cancelled') then
    raise exception 'invalid work order status' using errcode = '22023';
  end if;
  if v_note is not null and (char_length(v_note) > 1000 or private.looks_like_card_number(v_note)) then
    raise exception 'invalid note' using errcode = '22023';
  end if;
  if not private.work_order_transition_ok(wo.status, p_status) then
    raise exception 'illegal work order status transition' using errcode = 'P0001';
  end if;

  if p_status = 'resolved' then
    update public.maintenance_work_orders
       set status = p_status, resolved_at = now(), resolution_note = v_note where id = wo.id;
  elsif p_status = 'cancelled' then
    update public.maintenance_work_orders set status = p_status, resolution_note = v_note where id = wo.id;
  else
    update public.maintenance_work_orders set status = p_status where id = wo.id;
  end if;
  perform private.write_audit(wo.organization_id, v_uid, 'work_order.status_changed', 'work_order', wo.id,
    jsonb_build_object('property_id', wo.property_id, 'from', wo.status, 'to', p_status, 'note', v_note));

  if p_status in ('resolved','cancelled') and wo.room_id is not null then
    select * into rm from public.rooms r where r.id = wo.room_id;
    select count(*) into v_other from public.maintenance_work_orders w
     where w.room_id = wo.room_id and w.id <> wo.id and w.status not in ('resolved','cancelled');
    if rm.status in ('out_of_order','out_of_service') then
      v_hint := 'Room ' || rm.number || ' is still ' || replace(rm.status, '_', ' ')
             || '. Return it to service with update_room_status when it is ready.';
    end if;
  end if;
  return jsonb_build_object('id', wo.id, 'status', p_status, 'previous_status', wo.status,
    'room_id', wo.room_id, 'room_status', rm.status, 'other_open_work_orders_for_room', v_other, 'hint', v_hint);
end $$;
revoke all on function private.update_work_order_status_impl(uuid, text, text) from public, anon;
grant execute on function private.update_work_order_status_impl(uuid, text, text) to authenticated;
create function public.update_work_order_status(p_id uuid, p_status text, p_note text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.update_work_order_status_impl(p_id, p_status, p_note);
$$;
revoke all on function public.update_work_order_status(uuid, text, text) from public, anon;
grant execute on function public.update_work_order_status(uuid, text, text) to authenticated;

-- ================================================================== 2. inventory
create table public.inventory_items (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  sku             text not null check (sku ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  unit            text not null default 'each' check (char_length(btrim(unit)) between 1 and 20),
  category        text not null default 'general' check (char_length(btrim(category)) between 1 and 40),
  reorder_level   integer not null default 0 check (reorder_level between 0 and 1000000),
  par_level       integer not null default 0 check (par_level between 0 and 1000000),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (par_level >= reorder_level),
  constraint inventory_items_no_card_number check (name !~ '(\d[ -]?){13,}'),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  unique (property_id, sku),
  unique (id, property_id)
);
create index inventory_items_org_idx on public.inventory_items (organization_id);
create trigger inventory_items_touch before update on public.inventory_items
  for each row execute function private.touch_updated_at();

-- Append-only stock ledger. Current stock of an item = sum(delta).
-- Sign rules: receipt > 0, usage < 0, waste < 0, adjustment and count are signed (count = correction to the counted quantity).
create table public.inventory_movements (
  id              uuid primary key default gen_random_uuid(),
  seq             bigint generated always as identity,
  organization_id uuid not null,
  property_id     uuid not null,
  item_id         uuid not null,
  delta           integer not null check (delta <> 0 and abs(delta) <= 1000000),
  reason          text not null check (reason in ('receipt','usage','adjustment','waste','count')),
  note            text check (note is null or (char_length(note) <= 200 and note !~ '(\d[ -]?){13,}')),
  unit_cost_minor bigint check (unit_cost_minor is null or unit_cost_minor between 0 and 100000000),
  currency        char(3) not null check (currency ~ '^[A-Z]{3}$'),
  idempotency_key text check (idempotency_key is null or char_length(idempotency_key) between 1 and 100),
  created_by      uuid,
  created_at      timestamptz not null default now(),
  constraint inventory_movements_sign_rules check (
    (reason = 'receipt' and delta > 0) or (reason in ('usage','waste') and delta < 0) or reason in ('adjustment','count')),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (item_id, property_id) references public.inventory_items (id, property_id)
);
create index inventory_movements_org_idx on public.inventory_movements (organization_id);
create index inventory_movements_item_idx on public.inventory_movements (item_id, seq);
create unique index inventory_movements_idem_idx on public.inventory_movements (organization_id, idempotency_key)
  where idempotency_key is not null;
create trigger inventory_movements_no_update before update or delete on public.inventory_movements
  for each row execute function private.deny_modification();
create trigger inventory_movements_no_truncate before truncate on public.inventory_movements
  for each statement execute function private.deny_modification();

alter table public.inventory_items     enable row level security;
alter table public.inventory_movements enable row level security;
revoke all on public.inventory_items, public.inventory_movements from anon, authenticated;
grant select on public.inventory_items, public.inventory_movements to authenticated;
create policy inventory_items_select on public.inventory_items for select to authenticated
  using ((select private.is_org_member(organization_id)));
-- The ledger carries unit costs, so housekeeping reads stock through list_inventory only.
create policy inventory_movements_select on public.inventory_movements for select to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager','front_desk','accountant','viewer'])));

create function private.inventory_on_hand(p_item uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.delta), 0)::bigint from public.inventory_movements m where m.item_id = p_item;
$$;
revoke all on function private.inventory_on_hand(uuid) from public, anon, authenticated;

-- ---- create_inventory_item (owner, manager)
create function private.create_inventory_item_impl(
  p_property_id uuid, p_sku text, p_name text, p_unit text, p_category text, p_reorder_level int, p_par_level int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := private.require_auth();
  v_org  uuid;
  v_sku  text := upper(btrim(coalesce(p_sku, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_unit text := btrim(coalesce(p_unit, ''));
  v_cat  text := btrim(coalesce(p_category, ''));
  v_id   uuid;
begin
  select p.organization_id into v_org from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager'], 'property not found');
  if char_length(v_sku) > 40 or v_sku !~ '^[A-Z0-9][A-Z0-9._-]*\Z' then
    raise exception 'sku must be 1-40 letters, digits, dot, dash or underscore' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'name must be 1-120 characters' using errcode = '22023';
  end if;
  if char_length(v_unit) not between 1 and 20 then
    raise exception 'unit must be 1-20 characters' using errcode = '22023';
  end if;
  if char_length(v_cat) not between 1 and 40 then
    raise exception 'category must be 1-40 characters' using errcode = '22023';
  end if;
  if private.looks_like_card_number(v_name) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  if p_reorder_level is null or p_par_level is null or p_reorder_level not between 0 and 1000000
     or p_par_level not between 0 and 1000000 or p_par_level < p_reorder_level then
    raise exception 'levels must be whole numbers from 0 to 1000000 and par at least the reorder level' using errcode = '22023';
  end if;
  begin
    insert into public.inventory_items (organization_id, property_id, sku, name, unit, category, reorder_level, par_level)
    values (v_org, p_property_id, v_sku, v_name, v_unit, v_cat, p_reorder_level, p_par_level)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'sku already exists for this property' using errcode = 'P0001';
  end;
  perform private.write_audit(v_org, v_uid, 'inventory.item_created', 'inventory_item', v_id,
    jsonb_build_object('property_id', p_property_id, 'sku', v_sku, 'reorder_level', p_reorder_level, 'par_level', p_par_level));
  return v_id;
end $$;
revoke all on function private.create_inventory_item_impl(uuid, text, text, text, text, int, int) from public, anon;
grant execute on function private.create_inventory_item_impl(uuid, text, text, text, text, int, int) to authenticated;
create function public.create_inventory_item(p_property_id uuid, p_sku text, p_name text, p_unit text default 'each',
                                             p_category text default 'general', p_reorder_level int default 0,
                                             p_par_level int default 0)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_inventory_item_impl(p_property_id, p_sku, p_name, p_unit, p_category, p_reorder_level, p_par_level);
$$;
revoke all on function public.create_inventory_item(uuid, text, text, text, text, int, int) from public, anon;
grant execute on function public.create_inventory_item(uuid, text, text, text, text, int, int) to authenticated;

-- ---- update_inventory_item (owner, manager). Null argument = keep the current value. The sku never changes.
create function private.update_inventory_item_impl(
  p_item_id uuid, p_name text, p_unit text, p_category text, p_reorder_level int, p_par_level int, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := private.require_auth();
  it     public.inventory_items;
  v_name text;
  v_unit text;
  v_cat  text;
  v_re   int;
  v_par  int;
  v_act  boolean;
begin
  select * into it from public.inventory_items i where i.id = p_item_id for update;
  perform private.authorize(it.organization_id, array['owner','manager'], 'inventory item not found');
  v_name := btrim(coalesce(p_name, it.name));
  v_unit := btrim(coalesce(p_unit, it.unit));
  v_cat  := btrim(coalesce(p_category, it.category));
  v_re   := coalesce(p_reorder_level, it.reorder_level);
  v_par  := coalesce(p_par_level, it.par_level);
  v_act  := coalesce(p_active, it.active);
  if char_length(v_name) not between 1 and 120 then
    raise exception 'name must be 1-120 characters' using errcode = '22023';
  end if;
  if char_length(v_unit) not between 1 and 20 then
    raise exception 'unit must be 1-20 characters' using errcode = '22023';
  end if;
  if char_length(v_cat) not between 1 and 40 then
    raise exception 'category must be 1-40 characters' using errcode = '22023';
  end if;
  if private.looks_like_card_number(v_name) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  if v_re not between 0 and 1000000 or v_par not between 0 and 1000000 or v_par < v_re then
    raise exception 'levels must be whole numbers from 0 to 1000000 and par at least the reorder level' using errcode = '22023';
  end if;
  update public.inventory_items
     set name = v_name, unit = v_unit, category = v_cat, reorder_level = v_re, par_level = v_par, active = v_act
   where id = it.id;
  perform private.write_audit(it.organization_id, v_uid, 'inventory.item_updated', 'inventory_item', it.id,
    jsonb_build_object('property_id', it.property_id, 'sku', it.sku, 'reorder_level', v_re, 'par_level', v_par, 'active', v_act));
end $$;
revoke all on function private.update_inventory_item_impl(uuid, text, text, text, int, int, boolean) from public, anon;
grant execute on function private.update_inventory_item_impl(uuid, text, text, text, int, int, boolean) to authenticated;
create function public.update_inventory_item(p_item_id uuid, p_name text default null, p_unit text default null,
                                             p_category text default null, p_reorder_level int default null,
                                             p_par_level int default null, p_active boolean default null)
returns void language sql security invoker set search_path = '' as $$
  select private.update_inventory_item_impl(p_item_id, p_name, p_unit, p_category, p_reorder_level, p_par_level, p_active);
$$;
revoke all on function public.update_inventory_item(uuid, text, text, text, int, int, boolean) from public, anon;
grant execute on function public.update_inventory_item(uuid, text, text, text, int, int, boolean) to authenticated;

-- ---- record_inventory_movement
-- owner/manager: any reason. housekeeping: usage only (negative delta, no unit cost). Others: insufficient privileges.
-- Stock may not fall below zero, except count and adjustment entries made by owner/manager.
create function private.record_inventory_movement_impl(
  p_item_id uuid, p_delta int, p_reason text, p_note text, p_unit_cost_minor bigint, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := private.require_auth();
  it        public.inventory_items;
  mv        public.inventory_movements;
  v_role    text;
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
  v_cur     char(3);
  v_on_hand bigint;
  v_id      uuid;
begin
  select * into it from public.inventory_items i where i.id = p_item_id for update;
  v_role := private.authorize(it.organization_id, array['owner','manager','housekeeping'], 'inventory item not found');
  if p_reason is null or p_reason not in ('receipt','usage','adjustment','waste','count') then
    raise exception 'invalid inventory reason' using errcode = '22023';
  end if;
  if v_role = 'housekeeping' and (p_reason <> 'usage' or p_unit_cost_minor is not null) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 1000000 then
    raise exception 'quantity must be a non-zero whole number up to 1000000' using errcode = '22023';
  end if;
  if (p_reason = 'receipt' and p_delta < 0) or (p_reason in ('usage','waste') and p_delta > 0) then
    raise exception 'quantity sign does not match the reason' using errcode = '22023';
  end if;
  if p_unit_cost_minor is not null and p_unit_cost_minor not between 0 and 100000000 then
    raise exception 'unit cost must be between 0 and 100000000 minor units' using errcode = '22023';
  end if;
  if v_note is not null and (char_length(v_note) > 200 or private.looks_like_card_number(v_note)) then
    raise exception 'invalid note' using errcode = '22023';
  end if;
  if p_key is not null and char_length(p_key) not between 1 and 100 then
    raise exception 'invalid idempotency key' using errcode = '22023';
  end if;

  -- Idempotency: a repeated key with the same item, quantity and reason returns the original movement.
  if p_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('inventory-key:' || it.organization_id::text || ':' || p_key, 0));
    select * into mv from public.inventory_movements m
     where m.organization_id = it.organization_id and m.idempotency_key = p_key;
    if found then
      if mv.item_id = it.id and mv.delta = p_delta and mv.reason = p_reason then
        v_on_hand := private.inventory_on_hand(it.id);
        return jsonb_build_object('movement_id', mv.id, 'item_id', it.id, 'on_hand', v_on_hand,
          'below_reorder', (it.active and v_on_hand <= it.reorder_level), 'replayed', true);
      end if;
      raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
    end if;
  end if;

  if not it.active then
    raise exception 'inventory item is inactive' using errcode = 'P0001';
  end if;
  v_on_hand := private.inventory_on_hand(it.id);
  if p_delta < 0 and v_on_hand + p_delta < 0
     and not (p_reason in ('count','adjustment') and v_role in ('owner','manager')) then
    raise exception 'insufficient stock' using errcode = 'P0001';
  end if;

  select p.currency into v_cur from public.properties p where p.id = it.property_id;
  begin
    insert into public.inventory_movements (organization_id, property_id, item_id, delta, reason, note,
                                            unit_cost_minor, currency, idempotency_key, created_by)
    values (it.organization_id, it.property_id, it.id, p_delta, p_reason, v_note, p_unit_cost_minor, v_cur, p_key, v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
  end;
  v_on_hand := v_on_hand + p_delta;
  perform private.write_audit(it.organization_id, v_uid, 'inventory.movement_recorded', 'inventory_movement', v_id,
    jsonb_build_object('property_id', it.property_id, 'item_id', it.id, 'sku', it.sku, 'delta', p_delta,
                       'reason', p_reason, 'unit_cost_minor', p_unit_cost_minor, 'on_hand', v_on_hand));
  return jsonb_build_object('movement_id', v_id, 'item_id', it.id, 'on_hand', v_on_hand,
    'below_reorder', (it.active and v_on_hand <= it.reorder_level), 'replayed', false);
end $$;
revoke all on function private.record_inventory_movement_impl(uuid, int, text, text, bigint, text) from public, anon;
grant execute on function private.record_inventory_movement_impl(uuid, int, text, text, bigint, text) to authenticated;
create function public.record_inventory_movement(p_item_id uuid, p_delta int, p_reason text, p_note text default null,
                                                 p_unit_cost_minor bigint default null, p_idempotency_key text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.record_inventory_movement_impl(p_item_id, p_delta, p_reason, p_note, p_unit_cost_minor, p_idempotency_key);
$$;
revoke all on function public.record_inventory_movement(uuid, int, text, text, bigint, text) from public, anon;
grant execute on function public.record_inventory_movement(uuid, int, text, text, bigint, text) to authenticated;

-- ---- list_inventory (any member, no cost data)
create function private.list_inventory_impl(p_property_id uuid)
returns table (item_id uuid, sku text, name text, unit text, category text, reorder_level int, par_level int,
               active boolean, on_hand int, below_reorder boolean, to_par int, last_movement_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  perform private.require_auth();
  select p.organization_id into v_org from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager','front_desk','housekeeping','accountant','viewer'], 'property not found');
  return query
    select i.id, i.sku, i.name, i.unit, i.category, i.reorder_level, i.par_level, i.active,
           coalesce(s.stock, 0)::int,
           (i.active and coalesce(s.stock, 0) <= i.reorder_level),
           greatest(i.par_level - coalesce(s.stock, 0), 0)::int,
           s.last_at
    from public.inventory_items i
    left join (select m.item_id as mid, sum(m.delta) as stock, max(m.created_at) as last_at
               from public.inventory_movements m where m.property_id = p_property_id group by m.item_id) s on s.mid = i.id
    where i.property_id = p_property_id
    order by i.category, i.name, i.sku;
end $$;
revoke all on function private.list_inventory_impl(uuid) from public, anon;
grant execute on function private.list_inventory_impl(uuid) to authenticated;
create function public.list_inventory(p_property_id uuid)
returns table (item_id uuid, sku text, name text, unit text, category text, reorder_level int, par_level int,
               active boolean, on_hand int, below_reorder boolean, to_par int, last_movement_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from private.list_inventory_impl(p_property_id);
$$;
revoke all on function public.list_inventory(uuid) from public, anon;
grant execute on function public.list_inventory(uuid) to authenticated;

-- ================================================================== 3. staff shifts
-- Overlap rule: starts_local / ends_local are wall-clock timestamps in the property timezone, built from
-- shift_date + starts_at / ends_at (ends_at <= starts_at means the shift ends the next day). A GiST exclusion
-- constraint forbids overlapping scheduled shifts of one member on one property. A timezone lookup is not
-- immutable, so a tstzrange cannot be indexed: wall-clock ranges are compared instead. Consequences: daylight
-- saving changeovers are ignored (a 23 or 25 hour day) and the same member can be scheduled on two properties.
create table public.staff_shifts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  user_id         uuid not null,
  department      text not null check (department in ('front_desk','housekeeping','maintenance','management','food_beverage','other')),
  shift_date      date not null,
  starts_at       time not null,
  ends_at         time not null,
  note            text check (note is null or (char_length(note) <= 200 and note !~ '(\d[ -]?){13,}')),
  status          text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  created_by      uuid,
  created_at      timestamptz not null default now(),
  cancelled_at    timestamptz,
  cancelled_by    uuid,
  starts_local    timestamp generated always as (shift_date + starts_at) stored,
  ends_local      timestamp generated always as (shift_date + ends_at + interval '1 day' * (ends_at <= starts_at)::int) stored,
  check (ends_at <> starts_at),
  check (ends_local - starts_local <= interval '16 hours'),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade,
  constraint staff_shifts_no_overlap exclude using gist (
    property_id with =,
    user_id with =,
    tsrange(starts_local, ends_local, '[)') with &&
  ) where (status = 'scheduled')
);
create index staff_shifts_org_idx on public.staff_shifts (organization_id);
create index staff_shifts_property_date_idx on public.staff_shifts (property_id, shift_date);
create index staff_shifts_user_date_idx on public.staff_shifts (user_id, shift_date);

alter table public.staff_shifts enable row level security;
revoke all on public.staff_shifts from anon, authenticated;
grant select on public.staff_shifts to authenticated;
-- owner/manager read every shift of the organization, everyone else only their own.
create policy staff_shifts_select on public.staff_shifts for select to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager']))
         or (user_id = (select auth.uid()) and (select private.is_org_member(organization_id))));

-- ---- create_shift (owner, manager)
create function private.create_shift_impl(
  p_property_id uuid, p_user_id uuid, p_department text, p_shift_date date, p_starts_at time, p_ends_at time, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_auth();
  v_org   uuid;
  v_today date;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_len   interval;
  v_id    uuid;
begin
  select p.organization_id, (now() at time zone p.timezone)::date into v_org, v_today
    from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager'], 'property not found');
  if p_department is null or p_department not in ('front_desk','housekeeping','maintenance','management','food_beverage','other') then
    raise exception 'invalid department' using errcode = '22023';
  end if;
  if p_shift_date is null or p_starts_at is null or p_ends_at is null then
    raise exception 'shift date and times are required' using errcode = '22023';
  end if;
  if p_shift_date < v_today - 30 or p_shift_date > v_today + 365 then
    raise exception 'shift date is out of range' using errcode = '22023';
  end if;
  if p_ends_at = p_starts_at then
    raise exception 'a shift must not be zero length' using errcode = '22023';
  end if;
  v_len := p_ends_at - p_starts_at;
  if v_len < interval '0' then
    v_len := v_len + interval '1 day';
  end if;
  if v_len > interval '16 hours' then
    raise exception 'a shift must not be longer than 16 hours' using errcode = '22023';
  end if;
  if v_note is not null and (char_length(v_note) > 200 or private.looks_like_card_number(v_note)) then
    raise exception 'invalid note' using errcode = '22023';
  end if;
  if p_user_id is null or not exists (
       select 1 from public.organization_members m where m.organization_id = v_org and m.user_id = p_user_id) then
    raise exception 'staff member is not a member of this organization' using errcode = '22023';
  end if;
  begin
    insert into public.staff_shifts (organization_id, property_id, user_id, department, shift_date, starts_at, ends_at, note, created_by)
    values (v_org, p_property_id, p_user_id, p_department, p_shift_date, p_starts_at, p_ends_at, v_note, v_uid)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'shift overlaps an existing shift of this staff member' using errcode = 'P0001';
  end;
  perform private.write_audit(v_org, v_uid, 'shift.created', 'staff_shift', v_id,
    jsonb_build_object('property_id', p_property_id, 'user_id', p_user_id, 'department', p_department,
                       'shift_date', p_shift_date, 'starts_at', p_starts_at, 'ends_at', p_ends_at));
  return v_id;
end $$;
revoke all on function private.create_shift_impl(uuid, uuid, text, date, time, time, text) from public, anon;
grant execute on function private.create_shift_impl(uuid, uuid, text, date, time, time, text) to authenticated;
create function public.create_shift(p_property_id uuid, p_user_id uuid, p_department text, p_shift_date date,
                                    p_starts_at time, p_ends_at time, p_note text default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_shift_impl(p_property_id, p_user_id, p_department, p_shift_date, p_starts_at, p_ends_at, p_note);
$$;
revoke all on function public.create_shift(uuid, uuid, text, date, time, time, text) from public, anon;
grant execute on function public.create_shift(uuid, uuid, text, date, time, time, text) to authenticated;

-- ---- cancel_shift (owner, manager): the row stays, status becomes cancelled and frees the time slot.
create function private.cancel_shift_impl(p_shift_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  s     public.staff_shifts;
begin
  select * into s from public.staff_shifts x where x.id = p_shift_id for update;
  perform private.authorize(s.organization_id, array['owner','manager'], 'shift not found');
  if s.status = 'cancelled' then
    raise exception 'shift is already cancelled' using errcode = 'P0001';
  end if;
  update public.staff_shifts set status = 'cancelled', cancelled_at = now(), cancelled_by = v_uid where id = s.id;
  perform private.write_audit(s.organization_id, v_uid, 'shift.cancelled', 'staff_shift', s.id,
    jsonb_build_object('property_id', s.property_id, 'user_id', s.user_id, 'shift_date', s.shift_date));
end $$;
revoke all on function private.cancel_shift_impl(uuid) from public, anon;
grant execute on function private.cancel_shift_impl(uuid) to authenticated;
create function public.cancel_shift(p_shift_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.cancel_shift_impl(p_shift_id);
$$;
revoke all on function public.cancel_shift(uuid) from public, anon;
grant execute on function public.cancel_shift(uuid) to authenticated;

-- ---- list_shifts: SECURITY INVOKER, so the RLS policy decides what the caller sees.
create function public.list_shifts(p_property_id uuid, p_from date, p_to date)
returns table (shift_id uuid, user_id uuid, department text, shift_date date, starts_at time, ends_at time,
               overnight boolean, status text, note text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  perform 1 from public.properties p where p.id = p_property_id;
  if not found then
    raise exception 'property not found' using errcode = 'P0002';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid date range' using errcode = '22023';
  end if;
  if p_to - p_from + 1 > 366 then
    raise exception 'date range is limited to 366 days' using errcode = '22023';
  end if;
  return query
    select s.id, s.user_id, s.department, s.shift_date, s.starts_at, s.ends_at, (s.ends_at <= s.starts_at), s.status, s.note
    from public.staff_shifts s
    where s.property_id = p_property_id and s.shift_date between p_from and p_to
    order by s.shift_date, s.starts_at, s.user_id;
end $$;
revoke all on function public.list_shifts(uuid, date, date) from public, anon;
grant execute on function public.list_shifts(uuid, date, date) to authenticated;

-- ---- get_staffing_summary (any member, aggregates only, no guest data)
-- Shifts are attributed to their shift_date (an overnight shift counts on the day it starts).
-- Housekeeping workload: open and in-progress clean tasks, dirty rooms, departures that day (not cancelled,
-- not no-show) and how many of them have not yet checked out, plus in-house stayovers (the night spans the date).
create function private.get_staffing_summary_impl(p_property_id uuid, p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_org     uuid;
  v_tz      text;
  v_date    date;
  v_depts   jsonb;
  v_staff   int;
  v_hk      int;
  v_open    int;
  v_prog    int;
  v_dirty   int;
  v_dep     int;
  v_dep_rem int;
  v_stay    int;
begin
  perform private.require_auth();
  select p.organization_id, p.timezone into v_org, v_tz from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager','front_desk','housekeeping','accountant','viewer'], 'property not found');
  v_date := coalesce(p_date, (now() at time zone v_tz)::date);

  select jsonb_object_agg(d.dept, jsonb_build_object(
           'staff', coalesce(x.staff, 0), 'shifts', coalesce(x.shifts, 0), 'scheduled_minutes', coalesce(x.mins, 0)))
    into v_depts
  from (values ('front_desk'), ('housekeeping'), ('maintenance'), ('management'), ('food_beverage'), ('other')) d(dept)
  left join (select s.department as dep, count(distinct s.user_id)::int as staff, count(*)::int as shifts,
                    (sum(extract(epoch from (s.ends_local - s.starts_local))) / 60)::int as mins
             from public.staff_shifts s
             where s.property_id = p_property_id and s.shift_date = v_date and s.status = 'scheduled'
             group by s.department) x on x.dep = d.dept;

  select count(distinct s.user_id)::int into v_staff from public.staff_shifts s
   where s.property_id = p_property_id and s.shift_date = v_date and s.status = 'scheduled';
  select count(distinct s.user_id)::int into v_hk from public.staff_shifts s
   where s.property_id = p_property_id and s.shift_date = v_date and s.status = 'scheduled' and s.department = 'housekeeping';

  select count(*) filter (where t.status = 'open'), count(*) filter (where t.status = 'in_progress')
    into v_open, v_prog
    from public.housekeeping_tasks t where t.property_id = p_property_id and t.task_type = 'clean' and t.status <> 'done';
  select count(*) into v_dirty from public.rooms r where r.property_id = p_property_id and r.status = 'dirty';
  select count(*) filter (where r.check_out = v_date and r.status in ('pending','confirmed','checked_in','checked_out')),
         count(*) filter (where r.check_out = v_date and r.status in ('pending','confirmed','checked_in')),
         count(*) filter (where r.status = 'checked_in' and r.check_in < v_date and r.check_out > v_date)
    into v_dep, v_dep_rem, v_stay
    from public.reservations r where r.property_id = p_property_id;

  return jsonb_build_object(
    'property_id', p_property_id, 'date', v_date,
    'departments', v_depts, 'total_staff', v_staff,
    'housekeeping', jsonb_build_object(
        'scheduled_staff', v_hk, 'open_clean_tasks', v_open, 'in_progress_clean_tasks', v_prog,
        'dirty_rooms', v_dirty, 'departures_expected', v_dep, 'departures_remaining', v_dep_rem, 'stayovers', v_stay,
        'tasks_per_scheduled_housekeeper', round((v_open + v_prog)::numeric / nullif(v_hk, 0), 1)));
end $$;
revoke all on function private.get_staffing_summary_impl(uuid, date) from public, anon;
grant execute on function private.get_staffing_summary_impl(uuid, date) to authenticated;
create function public.get_staffing_summary(p_property_id uuid, p_date date default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_staffing_summary_impl(p_property_id, p_date);
$$;
revoke all on function public.get_staffing_summary(uuid, date) from public, anon;
grant execute on function public.get_staffing_summary(uuid, date) to authenticated;

-- ================================================================== 4. occupancy forecast
-- Deterministic, no machine learning. Definitions, per stay date D (a night: check_in <= D < check_out):
--   sellable_rooms   = rooms not out_of_order / out_of_service right now (same as get_dashboard), constant over the range.
--   otb_room_nights  = reservations with status pending, confirmed, checked_in or checked_out that cover night D.
--   otb_occupancy_pct = round(otb * 100 / sellable, 1), 0.0 when nothing is sellable.
--   arrivals / departures = those reservations with check_in = D / check_out = D.
--   otb_revenue_minor = sum over those reservations of (total_minor / nights), integer division (as get_dashboard).
-- Pickup estimate (stay dates from today on), with T = today in the property timezone and L = D - T days:
--   comparison dates D(k) = D - 7k for k = 1..8 that are already past (D(k) < T) and not before the first booking
--   date of the property (first created_at, in the property timezone).
--   N(k) = number of reservations (same status set) covering night D(k) that were booked inside the last L days
--   before it, that is with booking date in (D(k) - L, D(k)] using created_at in the property timezone.
--   avg_additional = mean of N(k) over the comparison dates, history_samples = how many dates were used.
--   pickup_estimate_room_nights = min(max(sellable, otb), otb + round(avg_additional)).
--   With no comparison date: estimate = OTB and no_history = true. Stay dates before T are actuals: estimate = OTB.
--   Reservations cancelled later are not visible (no cancellation timestamp), so N(k) is a net pickup.
--   projected_revenue_minor = otb_revenue_minor + (estimate - otb) * ADR, ADR = otb_revenue / otb nights, or the mean
--   room type base rate when there are no OTB nights.
create function private.get_occupancy_forecast_impl(p_property_id uuid, p_from date, p_days int)
returns table (stay_date date, sellable_rooms int, otb_room_nights int, otb_occupancy_pct numeric, arrivals int,
               departures int, pickup_avg_additional numeric, history_samples int, no_history boolean,
               pickup_estimate_room_nights int, pickup_estimate_occupancy_pct numeric,
               otb_revenue_minor bigint, projected_revenue_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org      uuid;
  v_tz       text;
  v_today    date;
  v_sellable int;
  v_first    date;
  v_rate     bigint;
begin
  perform private.require_auth();
  select p.organization_id, p.timezone into v_org, v_tz from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager','front_desk','accountant','viewer'], 'property not found');
  if p_from is null then
    raise exception 'invalid start date' using errcode = '22023';
  end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'days must be between 1 and 90' using errcode = '22023';
  end if;
  v_today := (now() at time zone v_tz)::date;
  select count(*)::int into v_sellable from public.rooms r
   where r.property_id = p_property_id and r.status not in ('out_of_order','out_of_service');
  select min((r.created_at at time zone v_tz)::date) into v_first from public.reservations r
   where r.property_id = p_property_id and r.status in ('pending','confirmed','checked_in','checked_out');
  select coalesce(round(avg(t.base_rate_minor))::bigint, 0) into v_rate from public.room_types t where t.property_id = p_property_id;

  return query
  with days as (
    select (p_from + k)::date as d from generate_series(0, p_days - 1) k
  ), res as (
    select r.check_in as ci, r.check_out as co, (r.total_minor / (r.check_out - r.check_in))::bigint as rate,
           (r.created_at at time zone v_tz)::date as booked
    from public.reservations r
    where r.property_id = p_property_id and r.status in ('pending','confirmed','checked_in','checked_out')
      and r.check_out > p_from - 56 and r.check_in <= p_from + p_days
  ), agg as (
    select dd.d,
           count(x.rate) filter (where x.ci <= dd.d and x.co > dd.d)::int as nights,
           coalesce(sum(x.rate) filter (where x.ci <= dd.d and x.co > dd.d), 0)::bigint as rev,
           count(x.rate) filter (where x.ci = dd.d)::int as arr,
           count(x.rate) filter (where x.co = dd.d)::int as dep
    from days dd left join res x on x.ci <= dd.d and x.co >= dd.d
    group by dd.d
  ), smp as (
    select dd.d, dd.d - 7 * kk.k as dp
    from days dd cross join generate_series(1, 8) kk(k)
    where dd.d >= v_today and dd.d - 7 * kk.k < v_today and dd.d - 7 * kk.k >= v_first
  ), smp_n as (
    select s.d, s.dp, count(x.rate) as n
    from smp s left join res x
      on x.ci <= s.dp and x.co > s.dp and x.booked <= s.dp and x.booked > s.dp - (s.d - v_today)
    group by s.d, s.dp
  ), smp_avg as (
    select q.d, count(*)::int as samples, avg(q.n) as avg_add from smp_n q group by q.d
  ), est as (
    select ag.d, ag.nights, ag.rev, ag.arr, ag.dep, sa.samples, sa.avg_add,
           least(greatest(v_sellable, ag.nights), ag.nights + round(coalesce(sa.avg_add, 0))::int) as est_nights,
           coalesce(ag.rev / nullif(ag.nights, 0), v_rate) as adr
    from agg ag left join smp_avg sa on sa.d = ag.d
  )
  select e.d, v_sellable, e.nights,
         coalesce(round(e.nights * 100.0 / nullif(v_sellable, 0), 1), 0.0),
         e.arr, e.dep,
         coalesce(round(e.avg_add, 1), 0.0),
         coalesce(e.samples, 0),
         (e.d >= v_today and e.samples is null),
         e.est_nights,
         coalesce(round(e.est_nights * 100.0 / nullif(v_sellable, 0), 1), 0.0),
         e.rev,
         e.rev + (e.est_nights - e.nights)::bigint * e.adr
  from est e
  order by e.d;
end $$;
revoke all on function private.get_occupancy_forecast_impl(uuid, date, int) from public, anon;
grant execute on function private.get_occupancy_forecast_impl(uuid, date, int) to authenticated;
create function public.get_occupancy_forecast(p_property_id uuid, p_from date, p_days int default 30)
returns table (stay_date date, sellable_rooms int, otb_room_nights int, otb_occupancy_pct numeric, arrivals int,
               departures int, pickup_avg_additional numeric, history_samples int, no_history boolean,
               pickup_estimate_room_nights int, pickup_estimate_occupancy_pct numeric,
               otb_revenue_minor bigint, projected_revenue_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select * from private.get_occupancy_forecast_impl(p_property_id, p_from, p_days);
$$;
revoke all on function public.get_occupancy_forecast(uuid, date, int) from public, anon;
grant execute on function public.get_occupancy_forecast(uuid, date, int) to authenticated;

-- ================================================================== 5. analytics
-- Realised stay nights (internal helper, no client EXECUTE): one row per reservation and night for reservations
-- with status checked_in or checked_out. A checked-out stay ends on the date of its check-out history entry when that
-- is earlier than the booked check_out (early departure), so today matches get_dashboard (in_house = checked_in).
-- rate_minor = total_minor / booked nights, integer division, exactly as in get_dashboard.
create function private.stay_nights(p_property uuid, p_from date, p_to date)
returns table (night date, reservation_id uuid, room_type_id uuid, source text, rate_minor bigint)
language sql stable security definer set search_path = '' as $$
  with st as (
    select r.id as rid, r.room_type_id as tid, r.source as src, r.check_in as ci,
           least(r.check_out, coalesce((select (h.created_at at time zone pr.timezone)::date
                                        from public.reservation_history h
                                        where h.reservation_id = r.id and h.action = 'checked_out'
                                        order by h.created_at desc limit 1), r.check_out)) as eff_out,
           (r.total_minor / (r.check_out - r.check_in))::bigint as rate
    from public.reservations r
    join public.properties pr on pr.id = r.property_id
    where r.property_id = p_property and r.status in ('checked_in','checked_out')
      and r.check_in <= p_to and r.check_out > p_from
  )
  select (greatest(st.ci, p_from) + g)::date, st.rid, st.tid, st.src, st.rate
  from st
  cross join lateral generate_series(0, least(st.eff_out, p_to + 1) - greatest(st.ci, p_from) - 1) g;
$$;
revoke all on function private.stay_nights(uuid, date, date) from public, anon, authenticated;

-- get_analytics_report. Definitions (same as get_dashboard where one exists):
--   sellable rooms = rooms not out_of_order / out_of_service now, used for every day of the range, so available room nights =
--   sellable * days. room_nights_sold = realised stay nights (see private.stay_nights). occupancy_pct = sold * 100 / available (1 decimal).
--   room_revenue_minor = sum of per-night rates, adr_minor = revenue / sold, revpar_minor = revenue / available (integer division).
--   Bookings, cancellations, no-shows and average length of stay are by arrival date (check_in inside the range):
--   cancellation_rate_pct = cancelled * 100 / bookings (all statuses), average_length_of_stay = mean booked nights of checked_in or
--   checked_out reservations. by_source uses reservations.source.
create function private.get_analytics_report_impl(p_property_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p        record;
  v_days   int;
  v_result jsonb;
begin
  perform private.require_auth();
  select pr.id, pr.name, pr.timezone, pr.currency, pr.organization_id into p
    from public.properties pr where pr.id = p_property_id;
  perform private.authorize(p.organization_id, array['owner','manager','accountant','viewer'], 'property not found');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid date range' using errcode = '22023';
  end if;
  v_days := p_to - p_from + 1;
  if v_days > 366 then
    raise exception 'date range is limited to 366 days' using errcode = '22023';
  end if;

  with sn as materialized (
    select * from private.stay_nights(p_property_id, p_from, p_to)
  ), sell as (
    select count(*)::int as n from public.rooms r
     where r.property_id = p_property_id and r.status not in ('out_of_order','out_of_service')
  ), days as (
    select (p_from + k)::date as d from generate_series(0, v_days - 1) k
  ), by_day as (
    select dd.d, count(sn.reservation_id)::int as sold, coalesce(sum(sn.rate_minor), 0)::bigint as rev
    from days dd left join sn on sn.night = dd.d group by dd.d
  ), by_type as (
    select rt.id, rt.code, rt.name,
           (select count(*)::int from public.rooms rm where rm.room_type_id = rt.id and rm.property_id = p_property_id
               and rm.status not in ('out_of_order','out_of_service')) as rooms,
           count(sn.reservation_id)::int as sold, coalesce(sum(sn.rate_minor), 0)::bigint as rev
    from public.room_types rt left join sn on sn.room_type_id = rt.id
    where rt.property_id = p_property_id group by rt.id, rt.code, rt.name
  ), arrivals as (
    select r.status, r.source, (r.check_out - r.check_in) as nights from public.reservations r
     where r.property_id = p_property_id and r.check_in between p_from and p_to
  ), src_sold as (
    select sn.source, count(*)::int as sold, sum(sn.rate_minor)::bigint as rev from sn group by sn.source
  ), src_book as (
    select a.source, count(*)::int as bookings, count(*) filter (where a.status = 'cancelled')::int as canc
    from arrivals a group by a.source
  ), by_src as (
    select coalesce(b.source, s.source) as source, coalesce(b.bookings, 0) as bookings, coalesce(b.canc, 0) as canc,
           coalesce(s.sold, 0) as sold, coalesce(s.rev, 0)::bigint as rev
    from src_book b full join src_sold s on s.source = b.source
  ), tot as (
    select coalesce(sum(bd.sold), 0)::bigint as sold, coalesce(sum(bd.rev), 0)::bigint as rev,
           (select n from sell)::bigint * v_days as avail
    from by_day bd
  )
  select jsonb_build_object(
    'property', jsonb_build_object('id', p.id, 'name', p.name, 'timezone', p.timezone, 'currency', p.currency),
    'from', p_from, 'to', p_to, 'days', v_days,
    'sellable_rooms', (select n from sell),
    'totals', jsonb_build_object(
      'available_room_nights', t.avail,
      'room_nights_sold', t.sold,
      'occupancy_pct', coalesce(round(t.sold * 100.0 / nullif(t.avail, 0), 1), 0.0),
      'room_revenue_minor', t.rev,
      'adr_minor', coalesce(t.rev / nullif(t.sold, 0), 0),
      'revpar_minor', coalesce(t.rev / nullif(t.avail, 0), 0),
      'bookings', (select count(*) from arrivals),
      'cancellations', (select count(*) from arrivals a where a.status = 'cancelled'),
      'cancellation_rate_pct', coalesce(round((select count(*) from arrivals a where a.status = 'cancelled') * 100.0
                                              / nullif((select count(*) from arrivals), 0), 1), 0.0),
      'no_shows', (select count(*) from arrivals a where a.status = 'no_show'),
      'average_length_of_stay', coalesce(round((select avg(a.nights) from arrivals a
                                                where a.status in ('checked_in','checked_out')), 2), 0.0)),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object(
        'date', bd.d, 'room_nights_sold', bd.sold, 'sellable_rooms', (select n from sell),
        'occupancy_pct', coalesce(round(bd.sold * 100.0 / nullif((select n from sell), 0), 1), 0.0),
        'room_revenue_minor', bd.rev,
        'adr_minor', coalesce(bd.rev / nullif(bd.sold, 0), 0),
        'revpar_minor', coalesce(bd.rev / nullif((select n from sell), 0), 0)) order by bd.d) from by_day bd), '[]'::jsonb),
    'by_room_type', coalesce((select jsonb_agg(jsonb_build_object(
        'room_type_id', bt.id, 'code', bt.code, 'name', bt.name, 'sellable_rooms', bt.rooms,
        'room_nights_sold', bt.sold,
        'occupancy_pct', coalesce(round(bt.sold * 100.0 / nullif(bt.rooms::bigint * v_days, 0), 1), 0.0),
        'room_revenue_minor', bt.rev,
        'adr_minor', coalesce(bt.rev / nullif(bt.sold, 0), 0),
        'revpar_minor', coalesce(bt.rev / nullif(bt.rooms::bigint * v_days, 0), 0)) order by bt.code) from by_type bt), '[]'::jsonb),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object(
        'source', bs.source, 'bookings', bs.bookings, 'cancellations', bs.canc, 'room_nights_sold', bs.sold,
        'room_revenue_minor', bs.rev, 'adr_minor', coalesce(bs.rev / nullif(bs.sold, 0), 0),
        'revenue_share_pct', coalesce(round(bs.rev * 100.0 / nullif(t.rev, 0), 1), 0.0)) order by bs.rev desc, bs.source)
      from by_src bs), '[]'::jsonb))
  into v_result
  from tot t;
  return v_result;
end $$;
revoke all on function private.get_analytics_report_impl(uuid, date, date) from public, anon;
grant execute on function private.get_analytics_report_impl(uuid, date, date) to authenticated;
create function public.get_analytics_report(p_property_id uuid, p_from date, p_to date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_analytics_report_impl(p_property_id, p_from, p_to);
$$;
revoke all on function public.get_analytics_report(uuid, date, date) from public, anon;
grant execute on function public.get_analytics_report(uuid, date, date) to authenticated;
