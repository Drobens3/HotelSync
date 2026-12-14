-- HotelSync Phase 3 / migration 5: RPCs (create_organization, get_dashboard) and demo seeding.
-- Pattern (ADR-011): public SECURITY INVOKER wrapper -> private SECURITY DEFINER implementation.

-- Append-only audit helper (definer functions only; no client privilege).
create function private.write_audit(p_org uuid, p_actor uuid, p_action text, p_entity text, p_entity_id uuid, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, details)
  values (p_org, p_actor, p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function private.write_audit(uuid, uuid, text, text, uuid, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------ demo seeding
-- Fictional "HotelSync Grand Hotel" data: 150 rooms (10 floors x 15), 5 room types, 40 guests
-- (example.com), deterministic reservations around the property's current business date.
-- Called only from private.create_organization_impl (no EXECUTE for any client role).
create function private.seed_demo_property(p_org uuid, p_property uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_today   date;
  v_tz      text;
  v_first   text[] := array['Amelia','Benjamin','Chloe','Daniel','Elena','Felix','Grace','Henry','Isla','Jonas',
                            'Kira','Liam','Maya','Noah','Olivia','Priya','Quentin','Rosa','Samuel','Tara'];
  v_last    text[] := array['Alder','Bishop','Castillo','Dalton','Ellison','Foster','Garner','Hayes','Ibarra','Jensen',
                            'Kline','Lawson','Mercer','Nolan','Okafor','Pruitt','Quincy','Rowe','Sutton','Tran'];
  v_blocked int[]  := array[37, 88, 112];  -- room ordinals that are out of order / out of service
begin
  select timezone into v_tz from public.properties where id = p_property and organization_id = p_org;
  if v_tz is null then
    raise exception 'property not found' using errcode = 'P0002';
  end if;
  v_today := (now() at time zone v_tz)::date;

  insert into public.room_types (organization_id, property_id, code, name, base_rate_minor, max_occupancy) values
    (p_org, p_property, 'STQ', 'Standard Queen',  12900, 2),
    (p_org, p_property, 'STK', 'Standard King',   14900, 2),
    (p_org, p_property, 'DLX', 'Deluxe King',     18900, 3),
    (p_org, p_property, 'JRS', 'Junior Suite',    24900, 4),
    (p_org, p_property, 'STE', 'Executive Suite', 34900, 4);

  -- 150 rooms, floors 1-10, numbers 101..115, 201..215, ..., 1001..1015. n = running ordinal 1..150.
  insert into public.rooms (organization_id, property_id, room_type_id, number, floor, status)
  select p_org, p_property, t.id, (f * 100 + i)::text, f,
         case
           when n in (37, 112) then 'out_of_order'
           when n = 88 then 'out_of_service'
           when n % 10 between 1 and 6 then 'occupied'
           when n % 10 = 7 then 'dirty'
           when n % 10 = 8 then case when n % 20 = 8 then 'occupied'
                                     when n % 3 = 0 then 'inspected' else 'clean' end
           when n % 10 = 9 then case when n % 20 = 9 then 'dirty' else 'inspected' end
           else case when n % 20 = 10 then 'clean' else 'available' end
         end
  from (select f, i, ((f - 1) * 15 + i) as n from generate_series(1, 10) f, generate_series(1, 15) i) s
  join public.room_types t on t.property_id = p_property
   and t.code = case when i <= 5 then 'STQ' when i <= 9 then 'STK' when i <= 12 then 'DLX'
                     when i <= 14 then 'JRS' else 'STE' end;

  insert into public.guests (organization_id, property_id, first_name, last_name, email, phone, vip, notes, is_demo)
  select p_org, p_property,
         v_first[(g - 1) % 20 + 1],
         v_last[((g - 1) / 20 + (g - 1) * 3) % 20 + 1],
         lower(v_first[(g - 1) % 20 + 1] || '.' || v_last[((g - 1) / 20 + (g - 1) * 3) % 20 + 1]) || '.' || lpad(g::text, 2, '0') || '@example.com',
         '+1-555-01' || lpad(g::text, 2, '0'),
         g % 9 = 0,
         case when g % 9 = 0 then 'Fictional demo VIP guest.' else null end,
         true
  from generate_series(1, 40) g;

  with rm as (
    select r.id as room_id, r.room_type_id, t.base_rate_minor as rate,
           (row_number() over (order by r.number::int))::int as n
    from public.rooms r join public.room_types t on t.id = r.room_type_id
    where r.property_id = p_property
  ), g as (
    select id, (row_number() over (order by email))::int as rn
    from public.guests where property_id = p_property
  ), plan as (
    -- in-house stays
    select n, 1 as k, room_id, room_type_id, rate, 'checked_in' as st, v_today - (1 + n % 3) as ci, v_today + 1 + n % 4 as co
      from rm where n % 10 between 1 and 5 and n <> all (v_blocked)
    union all  -- departing today, not yet checked out
    select n, 1, room_id, room_type_id, rate, 'checked_in', v_today - 2, v_today
      from rm where n % 10 = 6 and n <> all (v_blocked)
    union all  -- already checked out today
    select n, 1, room_id, room_type_id, rate, 'checked_out', v_today - 2, v_today
      from rm where n % 10 = 7 and n <> all (v_blocked)
    union all  -- same-day turnover on some departed rooms (back-to-back with the stay above)
    select n, 2, room_id, room_type_id, rate, 'confirmed', v_today, v_today + 2
      from rm where n % 20 = 7 and n <> all (v_blocked)
    union all  -- arrivals today (some already checked in)
    select n, 1, room_id, room_type_id, rate, case when n % 20 = 8 then 'checked_in' else 'confirmed' end, v_today, v_today + 2 + (n % 20 = 8)::int
      from rm where n % 10 = 8 and n <> all (v_blocked)
    union all  -- cancelled / no-show (never block the room)
    select n, 1, room_id, room_type_id, rate, case when n % 20 = 19 then 'no_show' else 'cancelled' end,
           case when n % 20 = 19 then v_today - 1 else v_today + 1 end,
           case when n % 20 = 19 then v_today + 1 else v_today + 3 end
      from rm where n % 10 = 9 and n <> all (v_blocked)
    union all  -- future confirmed stays
    select n, 1, room_id, room_type_id, rate, 'confirmed', v_today + 2 + n % 5, v_today + 4 + n % 5 + n % 3
      from rm where n % 10 = 0 and n <> all (v_blocked)
    union all  -- past history
    select n, 2, room_id, room_type_id, rate, 'checked_out', v_today - 9, v_today - 6
      from rm where n % 10 = 0 and n <> all (v_blocked)
    union all  -- future reservations without a room yet
    select 150 + s, 1, null::uuid, t.id, t.base_rate_minor,
           case when s % 2 = 0 then 'pending' else 'confirmed' end, v_today + 4 + s % 7, v_today + 6 + s % 7
      from generate_series(1, 12) s
      join public.room_types t on t.property_id = p_property
       and t.code = (array['STQ','STK','DLX','JRS','STE'])[s % 5 + 1]
  )
  insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, room_id,
                                   check_in, check_out, status, adults, children, total_minor, currency, source, is_demo)
  select p_org, p_property,
         'HSG-' || lpad((row_number() over (order by plan.n, plan.k))::text, 5, '0'),
         g.id, plan.room_type_id, plan.room_id, plan.ci, plan.co, plan.st,
         1 + plan.n % 2, case when plan.n % 5 = 0 then 1 else 0 end,
         plan.rate * (plan.co - plan.ci), 'USD',
         (array['direct','booking_site','phone','walk_in','corporate'])[plan.n % 5 + 1], true
  from plan join g on g.rn = ((plan.n + plan.k * 17) % 40) + 1;
end $$;
revoke all on function private.seed_demo_property(uuid, uuid) from public, anon, authenticated;

-- ------------------------------------------------------- create_organization
create function private.create_organization_impl(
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
    raise exception 'invalid timezone: %', left(v_tz, 64) using errcode = '22023';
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
revoke all on function private.create_organization_impl(text, text, text, text, boolean) from public, anon;
grant execute on function private.create_organization_impl(text, text, text, text, boolean) to authenticated;

create function public.create_organization(
  p_org_name text, p_property_name text, p_timezone text, p_currency text, p_with_demo_data boolean default false)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_organization_impl(p_org_name, p_property_name, p_timezone, p_currency, p_with_demo_data);
$$;
revoke all on function public.create_organization(text, text, text, text, boolean) from public, anon;
grant execute on function public.create_organization(text, text, text, text, boolean) to authenticated;

-- ------------------------------------------------------------- get_dashboard
-- SECURITY INVOKER: RLS decides what the caller can see; a non-member simply gets "property not found".
create function public.get_dashboard(p_property_id uuid, p_business_date date default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  p          record;
  d          date;
  r_total    int; r_avail int; r_occ int; r_dirty int; r_clean int; r_insp int; r_ooo int; r_oos int;
  v_sellable int;
  a_exp      int; a_in int; d_exp int; d_out int; v_inhouse int;
  v_rev      bigint;
begin
  select pr.id, pr.name, pr.timezone, pr.currency into p from public.properties pr where pr.id = p_property_id;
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
revoke all on function public.get_dashboard(uuid, date) from public, anon;
grant execute on function public.get_dashboard(uuid, date) to authenticated;
