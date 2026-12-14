-- HotelSync Phase 3 / migration 6: fixes from Vera's security review (applied migrations are not edited).
--  1. reservations: total_minor/currency no longer client-updatable; currency forced to the property currency.
--  2. organization_members changes are audited.
--  3. properties: clients cannot set total_rooms / is_demo on INSERT (column-level INSERT grant).
--  4. error messages no longer reflect user input (timezone, status transition).

-- ---------------------------------------------------------------- 1. reservation money columns
-- Price changes will go through an audited RPC in Phase 4; until then only definer code or the database owner writes them.
revoke update on public.reservations from authenticated;
grant update (guest_id, room_type_id, room_id, check_in, check_out, status, adults, children, source)
  on public.reservations to authenticated;

create function private.force_reservation_currency()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_cur char(3);
begin
  select p.currency into v_cur from public.properties p
  where p.id = new.property_id and p.organization_id = new.organization_id;
  if v_cur is not null and new.currency is distinct from v_cur then
    raise exception 'reservation currency must equal the property currency' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.force_reservation_currency() from public, anon, authenticated;
create trigger reservations_force_currency
  before insert or update of currency, property_id on public.reservations
  for each row execute function private.force_reservation_currency();

-- ---------------------------------------------------------------- 2. membership audit
create function private.audit_member_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.organization_members;
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(new.organization_id, (select auth.uid()), 'member.added', 'organization_member', null,
      jsonb_build_object('user_id', new.user_id, 'new_role', new.role));
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      perform private.write_audit(new.organization_id, (select auth.uid()), 'member.role_changed', 'organization_member', null,
        jsonb_build_object('user_id', new.user_id, 'old_role', old.role, 'new_role', new.role));
    end if;
  else
    perform private.write_audit(old.organization_id, (select auth.uid()), 'member.removed', 'organization_member', null,
      jsonb_build_object('user_id', old.user_id, 'old_role', old.role));
    return old;
  end if;
  return new;
end $$;
revoke all on function private.audit_member_change() from public, anon, authenticated;
create trigger organization_members_audit
  after insert or update of role or delete on public.organization_members
  for each row execute function private.audit_member_change();

-- ---------------------------------------------------------------- 3. properties INSERT columns
revoke insert on public.properties from authenticated;
grant insert (organization_id, name, timezone, currency, latitude, longitude, address, city, country)
  on public.properties to authenticated;

-- ---------------------------------------------------------------- 4. no reflected input
create or replace function private.validate_property_timezone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'invalid timezone' using errcode = '22023';
  end if;
  return new;
end $$;

create or replace function private.guard_reservation_transition()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if (old.status, new.status) in (
       ('pending','confirmed'), ('pending','cancelled'), ('pending','no_show'),
       ('confirmed','checked_in'), ('confirmed','cancelled'), ('confirmed','no_show'),
       ('checked_in','checked_out')) then
    return new;
  end if;
  raise exception 'illegal reservation status transition' using errcode = 'P0001';
end $$;

create or replace function private.create_organization_impl(
  p_org_name text, p_property_name text, p_timezone text, p_currency text, p_with_demo_data boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := (select auth.uid());
  v_org_name text := btrim(coalesce(p_org_name, ''));
  v_prop     text := btrim(coalesce(p_property_name, ''));
  v_tz       text := btrim(coalesce(p_timezone, ''));
  v_cur      text := upper(btrim(coalesce(p_currency, '')));
  v_demo     boolean := coalesce(p_with_demo_data, false);
  v_org      uuid;
  v_property uuid;
  v_slug     text;
  v_base     text;
  v_try      int := 0;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if char_length(v_org_name) not between 2 and 120 then
    raise exception 'organization name must be 2-120 characters' using errcode = '22023';
  end if;
  if char_length(v_prop) not between 2 and 120 then
    raise exception 'property name must be 2-120 characters' using errcode = '22023';
  end if;

  -- Demo data fixes location, timezone and currency (the seeded rates are USD, the dates are New York dates).
  if v_demo then
    v_tz := 'America/New_York';
    v_cur := 'USD';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = v_tz) then
    raise exception 'invalid timezone' using errcode = '22023';
  end if;
  if v_cur !~ '^[A-Z]{3}$' then
    raise exception 'invalid currency (expected a 3-letter ISO 4217 code)' using errcode = '22023';
  end if;

  -- Serialize per user so concurrent calls cannot exceed the cap.
  perform pg_advisory_xact_lock(hashtextextended('create_organization:' || v_uid::text, 0));
  if (select count(*) from public.organizations o where o.created_by = v_uid) >= 3 then
    raise exception 'You have reached the maximum of 3 organizations per user' using errcode = 'P0001';
  end if;

  v_base := trim(both '-' from regexp_replace(lower(v_org_name), '[^a-z0-9]+', '-', 'g'));
  v_base := trim(both '-' from left(v_base, 40));
  if v_base = '' then v_base := 'hotel'; end if;
  loop
    v_slug := v_base || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);
    exit when not exists (select 1 from public.organizations where slug = v_slug);
    v_try := v_try + 1;
    if v_try > 5 then raise exception 'could not allocate a unique slug'; end if;
  end loop;

  insert into public.organizations (name, slug, created_by) values (v_org_name, v_slug, v_uid)
  returning id into v_org;
  insert into public.organization_members (organization_id, user_id, role) values (v_org, v_uid, 'owner');

  if v_demo then
    insert into public.properties (organization_id, name, timezone, currency, latitude, longitude,
                                   address, city, country, is_demo)
    values (v_org, v_prop, v_tz, v_cur, 25.7907, -80.1300, '100 Ocean Boulevard (fictional)', 'Miami Beach', 'US', true)
    returning id into v_property;
    perform private.seed_demo_property(v_org, v_property);
  else
    insert into public.properties (organization_id, name, timezone, currency)
    values (v_org, v_prop, v_tz, v_cur) returning id into v_property;
  end if;

  perform private.write_audit(v_org, v_uid, 'organization.created', 'organization', v_org,
    jsonb_build_object('property_id', v_property, 'demo_data', v_demo));
  if v_demo then
    perform private.write_audit(v_org, v_uid, 'demo_data.seeded', 'property', v_property,
      jsonb_build_object('rooms', 150, 'room_types', 5, 'guests', 40));
  end if;
  return v_org;
end $$;
