-- HotelSync Phase 4 / migration 1: ADR-014 (guest PII hidden from housekeeping/viewer), workflow lockdown
-- (reservations and room status are written only through RPCs), shared helper functions, dashboard via definer.
-- Applied migrations are never edited; this file only adds or replaces objects.

-- ------------------------------------------------------------------ shared helpers
-- Roles allowed to read guest identity and anything that links a stay to a guest (folios, history).
create function private.can_read_guest_data(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = (select auth.uid())
      and m.role in ('owner','manager','front_desk','accountant')
  );
$$;
revoke all on function private.can_read_guest_data(uuid) from public, anon;
grant execute on function private.can_read_guest_data(uuid) to authenticated;

create function private.is_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.platform_role = 'super_admin');
$$;
revoke all on function private.is_super_admin() from public, anon;
grant execute on function private.is_super_admin() to authenticated;

-- Internal helpers: callable only from other definer functions (no client EXECUTE).
create function private.require_auth() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := (select auth.uid());
begin
  if v is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  return v;
end $$;
revoke all on function private.require_auth() from public, anon, authenticated;

create function private.caller_role(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.organization_members m
  where m.organization_id = p_org and m.user_id = (select auth.uid());
$$;
revoke all on function private.caller_role(uuid) from public, anon, authenticated;

-- Non-members (and unknown ids) get the same "not found" error as missing rows, so ids cannot be probed.
-- Members whose role is not allowed get 'insufficient privileges'.
create function private.authorize(p_org uuid, p_roles text[], p_not_found text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_role text;
begin
  v_role := private.caller_role(p_org);
  if v_role is null then
    raise exception '%', p_not_found using errcode = 'P0002';
  end if;
  if not (v_role = any (p_roles)) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  return v_role;
end $$;
revoke all on function private.authorize(uuid, text[], text) from public, anon, authenticated;

create function private.property_today(p_property uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone p.timezone)::date from public.properties p where p.id = p_property;
$$;
revoke all on function private.property_today(uuid) from public, anon, authenticated;

-- True when the text contains a run of 13 or more digits (optionally separated by single spaces or dashes),
-- i.e. something that could be a card number. HotelSync never stores card numbers or CVV.
create function private.looks_like_card_number(p text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(p ~ '(\d[ -]?){13,}', false);
$$;
revoke all on function private.looks_like_card_number(text) from public, anon, authenticated;

-- Shared trigger for append-only tables.
create function private.deny_modification() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end $$;
revoke all on function private.deny_modification() from public, anon, authenticated;

-- ------------------------------------------------------------------ ADR-014: guest PII
drop policy guests_select on public.guests;
create policy guests_select on public.guests for select to authenticated
  using ((select private.can_read_guest_data(organization_id)));

-- reservations.guest_id is a guest link (ADR-014), so the table itself is restricted ...
drop policy reservations_select on public.reservations;
create policy reservations_select on public.reservations for select to authenticated
  using ((select private.can_read_guest_data(organization_id)));

-- ... and all reservation writes go through RPCs (server-computed pricing, workflow rules, history, audit).
drop policy reservations_insert on public.reservations;
drop policy reservations_update on public.reservations;
revoke insert, update on public.reservations from authenticated;

-- Room status changes go through public.update_room_status / check-in / check-out.
drop policy rooms_update on public.rooms;
revoke update on public.rooms from authenticated;

-- Needed by composite FKs from folios / history / tasks.
alter table public.reservations add constraint reservations_id_property_key unique (id, property_id);

-- Stay information without guest identity, for every member (housekeeping, viewer included).
-- Deliberately NOT security_invoker: the base table is restricted by RLS, so the view runs with the owner's
-- rights and filters by membership itself. security_barrier stops leaky user predicates from running first.
create view public.room_stays with (security_barrier = true) as
  select r.id, r.organization_id, r.property_id, r.room_type_id, r.room_id,
         r.check_in, r.check_out, r.status, r.adults, r.children
  from public.reservations r
  where private.is_org_member(r.organization_id);
revoke all on public.room_stays from public, anon, authenticated;
grant select on public.room_stays to authenticated;

-- ------------------------------------------------------------------ dashboard through a definer implementation
-- Same JSON contract as before. The caller must be a member of the property's organization
-- (otherwise 'property not found'), so housekeeping/viewer still get the dashboard without reading reservations.
create function private.get_dashboard_impl(p_property_id uuid, p_business_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p          record;
  d          date;
  r_total    int; r_avail int; r_occ int; r_dirty int; r_clean int; r_insp int; r_ooo int; r_oos int;
  v_sellable int;
  a_exp      int; a_in int; d_exp int; d_out int; v_inhouse int;
  v_rev      bigint;
begin
  select pr.id, pr.name, pr.timezone, pr.currency into p
  from public.properties pr
  where pr.id = p_property_id and private.caller_role(pr.organization_id) is not null;
  if not found then
    raise exception 'property not found' using errcode = 'P0002';
  end if;
  d := coalesce(p_business_date, (now() at time zone p.timezone)::date);

  select count(*),
         count(*) filter (where status = 'available'),    count(*) filter (where status = 'occupied'),
         count(*) filter (where status = 'dirty'),        count(*) filter (where status = 'clean'),
         count(*) filter (where status = 'inspected'),    count(*) filter (where status = 'out_of_order'),
         count(*) filter (where status = 'out_of_service')
    into r_total, r_avail, r_occ, r_dirty, r_clean, r_insp, r_ooo, r_oos
    from public.rooms where property_id = p.id;
  v_sellable := r_total - (r_ooo + r_oos);

  select count(*) filter (where check_in = d and status in ('pending','confirmed','checked_in','checked_out')),
         count(*) filter (where check_in = d and status in ('checked_in','checked_out')),
         count(*) filter (where check_out = d and status in ('checked_in','checked_out')),
         count(*) filter (where check_out = d and status = 'checked_out'),
         count(*) filter (where status = 'checked_in' and check_in <= d and d < check_out),
         coalesce(sum((total_minor / (check_out - check_in))::bigint)
                  filter (where status = 'checked_in' and check_in <= d and d < check_out), 0)
    into a_exp, a_in, d_exp, d_out, v_inhouse, v_rev
    from public.reservations where property_id = p.id;

  return jsonb_build_object(
    'property', jsonb_build_object('id', p.id, 'name', p.name, 'timezone', p.timezone, 'currency', p.currency),
    'business_date', d,
    'rooms', jsonb_build_object('total', r_total, 'by_status', jsonb_build_object(
        'available', r_avail, 'occupied', r_occ, 'dirty', r_dirty, 'clean', r_clean,
        'inspected', r_insp, 'out_of_order', r_ooo, 'out_of_service', r_oos)),
    'occupancy', jsonb_build_object('occupied', r_occ, 'sellable', v_sellable,
        'percent', case when v_sellable > 0 then round(r_occ * 100.0 / v_sellable, 1) else 0.0 end),
    'arrivals', jsonb_build_object('expected', a_exp, 'checked_in', a_in),
    'departures', jsonb_build_object('expected', d_exp, 'checked_out', d_out),
    'in_house', v_inhouse,
    'revenue', jsonb_build_object(
        'room_revenue_today_minor', v_rev,
        'adr_minor', case when v_inhouse > 0 then v_rev / v_inhouse else 0 end,
        'revpar_minor', case when v_sellable > 0 then v_rev / v_sellable else 0 end)
  );
end $$;
revoke all on function private.get_dashboard_impl(uuid, date) from public, anon;
grant execute on function private.get_dashboard_impl(uuid, date) to authenticated;

create or replace function public.get_dashboard(p_property_id uuid, p_business_date date default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_dashboard_impl(p_property_id, p_business_date);
$$;
