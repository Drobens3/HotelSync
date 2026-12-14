-- HotelSync Phase 3 / migration 4: grants and Row Level Security for every public table.
-- Principles: anon has nothing; authenticated gets only the privileges listed here (no DELETE anywhere);
-- every policy is "to authenticated" and wraps helpers in (select ...) so they run once per statement.
-- Row-level policies decide WHICH rows; column-level grants decide WHICH columns can be updated.

alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;
alter table public.properties           enable row level security;
alter table public.room_types           enable row level security;
alter table public.rooms                enable row level security;
alter table public.guests               enable row level security;
alter table public.reservations         enable row level security;
alter table public.audit_logs           enable row level security;

revoke all on public.organizations, public.organization_members, public.properties, public.room_types,
              public.rooms, public.guests, public.reservations, public.audit_logs
  from anon, authenticated;

-- ---- organizations: read by members; rename by owner/manager; created only through create_organization()
grant select on public.organizations to authenticated;
grant update (name) on public.organizations to authenticated;
create policy organizations_select on public.organizations for select to authenticated
  using ((select private.is_org_member(id)));
create policy organizations_update on public.organizations for update to authenticated
  using ((select private.has_org_role(id, array['owner','manager'])))
  with check ((select private.has_org_role(id, array['owner','manager'])));

-- ---- organization_members: owners manage everyone; managers manage non-owner roles only
grant select, insert on public.organization_members to authenticated;
grant update (role) on public.organization_members to authenticated;
create policy members_select on public.organization_members for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy members_insert on public.organization_members for insert to authenticated
  with check (
    (select private.has_org_role(organization_id, array['owner']))
    or ((select private.has_org_role(organization_id, array['manager'])) and role <> 'owner')
  );
create policy members_update on public.organization_members for update to authenticated
  using (
    (select private.has_org_role(organization_id, array['owner']))
    or ((select private.has_org_role(organization_id, array['manager'])) and role <> 'owner')
  )
  with check (
    (select private.has_org_role(organization_id, array['owner']))
    or ((select private.has_org_role(organization_id, array['manager'])) and role <> 'owner')
  );

-- ---- properties (currency is immutable after creation: money integrity)
grant select, insert on public.properties to authenticated;
grant update (name, timezone, latitude, longitude, address, city, country) on public.properties to authenticated;
create policy properties_select on public.properties for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy properties_insert on public.properties for insert to authenticated
  with check ((select private.has_org_role(organization_id, array['owner','manager'])));
create policy properties_update on public.properties for update to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager'])))
  with check ((select private.has_org_role(organization_id, array['owner','manager'])));

-- ---- room_types
grant select, insert on public.room_types to authenticated;
grant update (name, base_rate_minor, max_occupancy) on public.room_types to authenticated;
create policy room_types_select on public.room_types for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy room_types_insert on public.room_types for insert to authenticated
  with check ((select private.has_org_role(organization_id, array['owner','manager'])));
create policy room_types_update on public.room_types for update to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager'])))
  with check ((select private.has_org_role(organization_id, array['owner','manager'])));

-- ---- rooms: inventory added by owner/manager; status changed by operational roles
grant select, insert on public.rooms to authenticated;
grant update (status) on public.rooms to authenticated;
create policy rooms_select on public.rooms for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy rooms_insert on public.rooms for insert to authenticated
  with check ((select private.has_org_role(organization_id, array['owner','manager'])));
create policy rooms_update on public.rooms for update to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager','front_desk','housekeeping'])))
  with check ((select private.has_org_role(organization_id, array['owner','manager','front_desk','housekeeping'])));

-- ---- guests (PII)
grant select, insert on public.guests to authenticated;
grant update (first_name, last_name, email, phone, vip, notes) on public.guests to authenticated;
create policy guests_select on public.guests for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy guests_insert on public.guests for insert to authenticated
  with check ((select private.has_org_role(organization_id, array['owner','manager','front_desk'])));
create policy guests_update on public.guests for update to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager','front_desk'])))
  with check ((select private.has_org_role(organization_id, array['owner','manager','front_desk'])));

-- ---- reservations
grant select, insert on public.reservations to authenticated;
grant update (guest_id, room_type_id, room_id, check_in, check_out, status, adults, children,
              total_minor, currency, source) on public.reservations to authenticated;
create policy reservations_select on public.reservations for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy reservations_insert on public.reservations for insert to authenticated
  with check ((select private.has_org_role(organization_id, array['owner','manager','front_desk'])));
create policy reservations_update on public.reservations for update to authenticated
  using ((select private.has_org_role(organization_id, array['owner','manager','front_desk'])))
  with check ((select private.has_org_role(organization_id, array['owner','manager','front_desk'])));

-- ---- audit_logs: members read their organization's log; rows are written only by definer functions
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (organization_id is not null and (select private.is_org_member(organization_id)));

-- RLS policy columns are indexed: organization_id on every table (see migrations 2 and 3), and
-- organization_members(user_id) / PK(organization_id, user_id) for the helper lookups.
