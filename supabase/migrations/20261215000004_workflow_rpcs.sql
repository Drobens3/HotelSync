-- HotelSync Phase 4 / migration 4: reservation, folio and housekeeping RPCs.
-- Pattern (ADR-011): public SECURITY INVOKER wrapper -> private SECURITY DEFINER *_impl with search_path = ''.
-- Every impl: auth.uid() required, entity looked up, membership + role checked (non-members get the same
-- "not found" as a missing row), inputs validated, fixed error messages, audit_logs row written.
-- Error codes: 28000 auth, P0002 not found, 42501 insufficient privileges, 22023 invalid input, P0001 business rule.

-- ================================================================== availability
-- Free units of a room type over the whole stay = min over nights of (sellable rooms - active reservations).
-- Rooms currently out_of_order / out_of_service are not counted (no maintenance calendar yet).
create function private.type_availability(p_property uuid, p_type uuid, p_in date, p_out date)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(min(greatest(i.total - (
      select count(*) from public.reservations r
      where r.property_id = p_property and r.room_type_id = p_type
        and r.status in ('pending','confirmed','checked_in')
        and r.check_in <= d.night and r.check_out > d.night), 0)), 0)::int
  from (select p_in + n as night from generate_series(0, p_out - p_in - 1) n) d,
       (select count(*) as total from public.rooms rm
        where rm.property_id = p_property and rm.room_type_id = p_type
          and rm.status not in ('out_of_order','out_of_service')) i;
$$;
revoke all on function private.type_availability(uuid, uuid, date, date) from public, anon, authenticated;

create function private.search_availability_impl(p_property_id uuid, p_check_in date, p_check_out date)
returns table (room_type_id uuid, code text, name text, available int, nightly_rate_minor bigint, total_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  perform private.require_auth();
  select p.organization_id into v_org from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager','front_desk','housekeeping','accountant','viewer'], 'property not found');
  if p_check_in is null or p_check_out is null or p_check_out <= p_check_in then
    raise exception 'check-out must be after check-in' using errcode = '22023';
  end if;
  if p_check_out - p_check_in > 60 then
    raise exception 'stays are limited to 60 nights' using errcode = '22023';
  end if;
  return query
    select t.id, t.code, t.name,
           private.type_availability(p_property_id, t.id, p_check_in, p_check_out),
           t.base_rate_minor,
           t.base_rate_minor * (p_check_out - p_check_in)
    from public.room_types t
    where t.property_id = p_property_id
    order by t.base_rate_minor, t.code;
end $$;
revoke all on function private.search_availability_impl(uuid, date, date) from public, anon;
grant execute on function private.search_availability_impl(uuid, date, date) to authenticated;

create function public.search_availability(p_property_id uuid, p_check_in date, p_check_out date)
returns table (room_type_id uuid, code text, name text, available int, nightly_rate_minor bigint, total_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select * from private.search_availability_impl(p_property_id, p_check_in, p_check_out);
$$;
revoke all on function public.search_availability(uuid, date, date) from public, anon;
grant execute on function public.search_availability(uuid, date, date) to authenticated;

-- ================================================================== create_reservation
create function private.create_reservation_impl(
  p_property_id uuid, p_room_type_id uuid, p_check_in date, p_check_out date, p_adults int, p_children int,
  p_guest jsonb, p_guest_id uuid, p_room_id uuid, p_source text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := private.require_auth();
  v_org    uuid;
  v_cur    char(3);
  v_today  date;
  v_nights int;
  v_rate   bigint;
  v_cap    int;
  v_guest  uuid;
  v_first  text; v_last text; v_email text; v_phone text;
  v_room   record;
  v_code   text;
  v_res    uuid;
  v_try    int := 0;
begin
  select p.organization_id, p.currency, (now() at time zone p.timezone)::date
    into v_org, v_cur, v_today from public.properties p where p.id = p_property_id;
  perform private.authorize(v_org, array['owner','manager','front_desk'], 'property not found');

  if p_check_in is null or p_check_out is null or p_check_out <= p_check_in then
    raise exception 'check-out must be after check-in' using errcode = '22023';
  end if;
  v_nights := p_check_out - p_check_in;
  if v_nights > 60 then
    raise exception 'stays are limited to 60 nights' using errcode = '22023';
  end if;
  if p_check_in < v_today then
    raise exception 'check-in date is in the past' using errcode = '22023';
  end if;
  if p_check_in > v_today + 730 then
    raise exception 'check-in date is too far in the future' using errcode = '22023';
  end if;
  if p_adults is null or p_adults not between 1 and 12 or p_children is null or p_children not between 0 and 12 then
    raise exception 'invalid number of guests' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('direct','phone','walk_in','booking_site','corporate','other') then
    raise exception 'invalid reservation source' using errcode = '22023';
  end if;
  if (p_guest is null) = (p_guest_id is null) then
    raise exception 'provide either guest details or a guest id' using errcode = '22023';
  end if;

  -- Serialize bookings per room type so concurrent calls cannot oversell inventory.
  perform pg_advisory_xact_lock(hashtextextended('availability:' || p_room_type_id::text, 0));

  select t.base_rate_minor, t.max_occupancy into v_rate, v_cap
  from public.room_types t where t.id = p_room_type_id and t.property_id = p_property_id;
  if not found then
    raise exception 'room type not found' using errcode = 'P0002';
  end if;
  if p_adults + p_children > v_cap then
    raise exception 'party exceeds room type capacity' using errcode = '22023';
  end if;

  if private.type_availability(p_property_id, p_room_type_id, p_check_in, p_check_out) <= 0 then
    raise exception 'no availability for the selected room type and dates' using errcode = 'P0001';
  end if;

  if p_room_id is not null then
    select r.room_type_id, r.status into v_room from public.rooms r
    where r.id = p_room_id and r.property_id = p_property_id;
    if not found then
      raise exception 'room not found' using errcode = 'P0002';
    end if;
    if v_room.room_type_id <> p_room_type_id then
      raise exception 'room does not belong to the selected room type' using errcode = '22023';
    end if;
    if v_room.status in ('out_of_order','out_of_service') then
      raise exception 'room is out of service' using errcode = 'P0001';
    end if;
  end if;

  if p_guest_id is not null then
    select g.id into v_guest from public.guests g where g.id = p_guest_id and g.property_id = p_property_id;
    if not found then
      raise exception 'guest not found' using errcode = 'P0002';
    end if;
  else
    if jsonb_typeof(p_guest) <> 'object' then
      raise exception 'invalid guest details' using errcode = '22023';
    end if;
    v_first := btrim(coalesce(p_guest ->> 'first_name', ''));
    v_last  := btrim(coalesce(p_guest ->> 'last_name', ''));
    v_email := nullif(btrim(coalesce(p_guest ->> 'email', '')), '');
    v_phone := nullif(btrim(coalesce(p_guest ->> 'phone', '')), '');
    if char_length(v_first) not between 1 and 80 or char_length(v_last) not between 1 and 80 then
      raise exception 'guest first and last name are required (1-80 characters)' using errcode = '22023';
    end if;
    if v_email is not null and (char_length(v_email) > 254 or v_email not like '%_@_%') then
      raise exception 'invalid guest email' using errcode = '22023';
    end if;
    if v_phone is not null and char_length(v_phone) > 40 then
      raise exception 'invalid guest phone' using errcode = '22023';
    end if;
    insert into public.guests (organization_id, property_id, first_name, last_name, email, phone)
    values (v_org, p_property_id, v_first, v_last, v_email, v_phone) returning id into v_guest;
  end if;

  loop
    v_code := 'HS-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 8));
    exit when not exists (select 1 from public.reservations r where r.property_id = p_property_id and r.confirmation_code = v_code);
    v_try := v_try + 1;
    if v_try > 5 then raise exception 'could not allocate a confirmation code'; end if;
  end loop;

  begin
    insert into public.reservations (organization_id, property_id, confirmation_code, guest_id, room_type_id, room_id,
                                     check_in, check_out, status, adults, children, total_minor, currency, source)
    values (v_org, p_property_id, v_code, v_guest, p_room_type_id, p_room_id,
            p_check_in, p_check_out, 'confirmed', p_adults, p_children, v_rate * v_nights, v_cur, p_source)
    returning id into v_res;
  exception when exclusion_violation then
    raise exception 'room is not available for the selected dates' using errcode = 'P0001';
  end;

  insert into public.reservation_history (organization_id, property_id, reservation_id, action, to_status, details, actor_id)
  values (v_org, p_property_id, v_res, 'created', 'confirmed',
          jsonb_build_object('nights', v_nights, 'total_minor', v_rate * v_nights, 'room_id', p_room_id), v_uid);
  perform private.write_audit(v_org, v_uid, 'reservation.created', 'reservation', v_res,
    jsonb_build_object('property_id', p_property_id, 'room_type_id', p_room_type_id, 'check_in', p_check_in,
                       'check_out', p_check_out, 'total_minor', v_rate * v_nights, 'source', p_source));
  return v_res;
end $$;
revoke all on function private.create_reservation_impl(uuid, uuid, date, date, int, int, jsonb, uuid, uuid, text) from public, anon;
grant execute on function private.create_reservation_impl(uuid, uuid, date, date, int, int, jsonb, uuid, uuid, text) to authenticated;

create function public.create_reservation(
  p_property_id uuid, p_room_type_id uuid, p_check_in date, p_check_out date,
  p_adults int default 1, p_children int default 0, p_guest jsonb default null, p_guest_id uuid default null,
  p_room_id uuid default null, p_source text default 'direct')
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_reservation_impl(p_property_id, p_room_type_id, p_check_in, p_check_out, p_adults, p_children,
                                         p_guest, p_guest_id, p_room_id, p_source);
$$;
revoke all on function public.create_reservation(uuid, uuid, date, date, int, int, jsonb, uuid, uuid, text) from public, anon;
grant execute on function public.create_reservation(uuid, uuid, date, date, int, int, jsonb, uuid, uuid, text) to authenticated;

-- ================================================================== cancel / no-show / assign
create function private.cancel_reservation_impl(p_reservation_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  r     public.reservations;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  perform private.authorize(r.organization_id, array['owner','manager','front_desk'], 'reservation not found');
  if char_length(v_reason) not between 3 and 200 then
    raise exception 'a reason of 3-200 characters is required' using errcode = '22023';
  end if;
  if private.looks_like_card_number(v_reason) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  if r.status not in ('pending','confirmed') then
    raise exception 'reservation cannot be cancelled in its current status' using errcode = 'P0001';
  end if;
  update public.reservations set status = 'cancelled' where id = r.id;
  insert into public.reservation_history (organization_id, property_id, reservation_id, action, from_status, to_status, details, actor_id)
  values (r.organization_id, r.property_id, r.id, 'cancelled', r.status, 'cancelled', jsonb_build_object('reason', v_reason), v_uid);
  perform private.write_audit(r.organization_id, v_uid, 'reservation.cancelled', 'reservation', r.id,
    jsonb_build_object('property_id', r.property_id, 'from_status', r.status, 'reason', v_reason));
end $$;
revoke all on function private.cancel_reservation_impl(uuid, text) from public, anon;
grant execute on function private.cancel_reservation_impl(uuid, text) to authenticated;
create function public.cancel_reservation(p_reservation_id uuid, p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select private.cancel_reservation_impl(p_reservation_id, p_reason);
$$;
revoke all on function public.cancel_reservation(uuid, text) from public, anon;
grant execute on function public.cancel_reservation(uuid, text) to authenticated;

create function private.mark_no_show_impl(p_reservation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  r     public.reservations;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  perform private.authorize(r.organization_id, array['owner','manager','front_desk'], 'reservation not found');
  if r.status not in ('pending','confirmed') then
    raise exception 'reservation cannot be marked as no-show in its current status' using errcode = 'P0001';
  end if;
  if private.property_today(r.property_id) < r.check_in then
    raise exception 'arrival date has not been reached' using errcode = 'P0001';
  end if;
  update public.reservations set status = 'no_show' where id = r.id;
  insert into public.reservation_history (organization_id, property_id, reservation_id, action, from_status, to_status, actor_id)
  values (r.organization_id, r.property_id, r.id, 'no_show', r.status, 'no_show', v_uid);
  perform private.write_audit(r.organization_id, v_uid, 'reservation.no_show', 'reservation', r.id,
    jsonb_build_object('property_id', r.property_id, 'from_status', r.status));
end $$;
revoke all on function private.mark_no_show_impl(uuid) from public, anon;
grant execute on function private.mark_no_show_impl(uuid) to authenticated;
create function public.mark_no_show(p_reservation_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.mark_no_show_impl(p_reservation_id);
$$;
revoke all on function public.mark_no_show(uuid) from public, anon;
grant execute on function public.mark_no_show(uuid) to authenticated;

create function private.assign_room_impl(p_reservation_id uuid, p_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := private.require_auth();
  r      public.reservations;
  v_room record;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  perform private.authorize(r.organization_id, array['owner','manager','front_desk'], 'reservation not found');
  if r.status not in ('pending','confirmed') then
    raise exception 'reservation cannot be changed in its current status' using errcode = 'P0001';
  end if;
  select rm.room_type_id, rm.status into v_room from public.rooms rm where rm.id = p_room_id and rm.property_id = r.property_id;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if v_room.room_type_id <> r.room_type_id then
    raise exception 'room does not belong to the reserved room type' using errcode = '22023';
  end if;
  if v_room.status in ('out_of_order','out_of_service') then
    raise exception 'room is out of service' using errcode = 'P0001';
  end if;
  begin
    update public.reservations set room_id = p_room_id where id = r.id;
  exception when exclusion_violation then
    raise exception 'room is not available for the selected dates' using errcode = 'P0001';
  end;
  insert into public.reservation_history (organization_id, property_id, reservation_id, action, from_status, to_status, details, actor_id)
  values (r.organization_id, r.property_id, r.id, 'room_assigned', r.status, r.status,
          jsonb_build_object('old_room_id', r.room_id, 'room_id', p_room_id), v_uid);
  perform private.write_audit(r.organization_id, v_uid, 'reservation.room_assigned', 'reservation', r.id,
    jsonb_build_object('property_id', r.property_id, 'room_id', p_room_id));
end $$;
revoke all on function private.assign_room_impl(uuid, uuid) from public, anon;
grant execute on function private.assign_room_impl(uuid, uuid) to authenticated;
create function public.assign_room(p_reservation_id uuid, p_room_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.assign_room_impl(p_reservation_id, p_room_id);
$$;
revoke all on function public.assign_room(uuid, uuid) from public, anon;
grant execute on function public.assign_room(uuid, uuid) to authenticated;

-- ================================================================== check_in
-- Decision: check-in posts ONE room charge per night (category 'room', description 'Room charge YYYY-MM-DD'),
-- all nights at once, so the folio balance equals reservations.total_minor from the first minute.
-- total_minor is split as total / nights with the remainder (cents) spread over the first nights, so the sum is exact.
-- Taxes are not modeled yet (no tax lines are posted).
create function private.check_in_impl(p_reservation_id uuid, p_room_id uuid, p_override boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := private.require_auth();
  r        public.reservations;
  v_role   text;
  v_room_id uuid;
  v_room   record;
  v_today  date;
  v_nights int;
  v_base   bigint;
  v_rem    int;
  v_folio  uuid;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  v_role := private.authorize(r.organization_id, array['owner','manager','front_desk'], 'reservation not found');
  if coalesce(p_override, false) and v_role not in ('owner','manager') then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if r.status <> 'confirmed' then
    raise exception 'only confirmed reservations can be checked in' using errcode = 'P0001';
  end if;
  v_today := private.property_today(r.property_id);
  if coalesce(p_override, false) then
    if v_today >= r.check_out then
      raise exception 'the stay has already ended' using errcode = 'P0001';
    end if;
  elsif v_today <> r.check_in then
    raise exception 'check-in is only allowed on the arrival date' using errcode = 'P0001';
  end if;

  v_room_id := coalesce(p_room_id, r.room_id);
  if v_room_id is null then
    raise exception 'a room must be assigned before check-in' using errcode = 'P0001';
  end if;
  select rm.room_type_id, rm.status into v_room from public.rooms rm
  where rm.id = v_room_id and rm.property_id = r.property_id for update;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if v_room.room_type_id <> r.room_type_id then
    raise exception 'room does not belong to the reserved room type' using errcode = '22023';
  end if;
  if v_room.status = 'occupied' then
    raise exception 'room is occupied' using errcode = 'P0001';
  elsif v_room.status in ('out_of_order','out_of_service') then
    raise exception 'room is out of service' using errcode = 'P0001';
  elsif v_room.status = 'dirty' and not coalesce(p_override, false) then
    raise exception 'room is not clean' using errcode = 'P0001';
  end if;

  begin
    update public.reservations set room_id = v_room_id, status = 'checked_in' where id = r.id;
  exception when exclusion_violation then
    raise exception 'room is not available for the selected dates' using errcode = 'P0001';
  end;
  update public.rooms set status = 'occupied' where id = v_room_id;

  insert into public.folios (organization_id, property_id, reservation_id, currency)
  values (r.organization_id, r.property_id, r.id, r.currency) returning id into v_folio;

  v_nights := r.check_out - r.check_in;
  v_base := r.total_minor / v_nights;
  v_rem  := (r.total_minor % v_nights)::int;
  insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor,
                                    description, idempotency_key, posted_by)
  select r.organization_id, r.property_id, v_folio, 'charge', 'room',
         v_base + case when n < v_rem then 1 else 0 end,
         'Room charge ' || to_char(r.check_in + n, 'YYYY-MM-DD'),
         'room:' || r.id::text || ':' || to_char(r.check_in + n, 'YYYY-MM-DD'), v_uid
  from generate_series(0, v_nights - 1) n
  where v_base + case when n < v_rem then 1 else 0 end > 0;

  insert into public.reservation_history (organization_id, property_id, reservation_id, action, from_status, to_status, details, actor_id)
  values (r.organization_id, r.property_id, r.id, 'checked_in', 'confirmed', 'checked_in',
          jsonb_build_object('room_id', v_room_id, 'override', coalesce(p_override, false), 'folio_id', v_folio), v_uid);
  perform private.write_audit(r.organization_id, v_uid, 'reservation.checked_in', 'reservation', r.id,
    jsonb_build_object('property_id', r.property_id, 'room_id', v_room_id, 'override', coalesce(p_override, false),
                       'folio_id', v_folio, 'room_charges_minor', r.total_minor));
  return v_folio;
end $$;
revoke all on function private.check_in_impl(uuid, uuid, boolean) from public, anon;
grant execute on function private.check_in_impl(uuid, uuid, boolean) to authenticated;
create function public.check_in(p_reservation_id uuid, p_room_id uuid default null, p_override boolean default false)
returns uuid language sql security invoker set search_path = '' as $$
  select private.check_in_impl(p_reservation_id, p_room_id, p_override);
$$;
revoke all on function public.check_in(uuid, uuid, boolean) from public, anon;
grant execute on function public.check_in(uuid, uuid, boolean) to authenticated;

-- ================================================================== check_out
create function private.check_out_impl(p_reservation_id uuid, p_allow_balance boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_auth();
  r       public.reservations;
  v_role  text;
  v_folio uuid;
  v_bal   bigint;
  v_task  uuid;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  v_role := private.authorize(r.organization_id, array['owner','manager','front_desk'], 'reservation not found');
  if coalesce(p_allow_balance, false) and v_role not in ('owner','manager') then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if r.status <> 'checked_in' then
    raise exception 'only checked-in reservations can be checked out' using errcode = 'P0001';
  end if;
  select f.id into v_folio from public.folios f where f.reservation_id = r.id for update;
  v_bal := case when v_folio is null then 0 else private.folio_balance(v_folio) end;
  if v_bal <> 0 and not coalesce(p_allow_balance, false) then
    raise exception 'folio balance must be zero before check-out' using errcode = 'P0001';
  end if;

  update public.reservations set status = 'checked_out' where id = r.id;
  update public.rooms set status = case when status in ('out_of_order','out_of_service') then status else 'dirty' end
   where id = r.room_id;
  if v_folio is not null then
    update public.folios set status = 'closed', closed_at = now() where id = v_folio;
  end if;
  select t.id into v_task from public.housekeeping_tasks t
   where t.room_id = r.room_id and t.task_type = 'clean' and t.status <> 'done';
  if v_task is null then
    insert into public.housekeeping_tasks (organization_id, property_id, room_id, task_type, notes, created_by)
    values (r.organization_id, r.property_id, r.room_id, 'clean', 'Departure clean', v_uid) returning id into v_task;
  end if;

  insert into public.reservation_history (organization_id, property_id, reservation_id, action, from_status, to_status, details, actor_id)
  values (r.organization_id, r.property_id, r.id, 'checked_out', 'checked_in', 'checked_out',
          jsonb_build_object('balance_minor', v_bal, 'balance_override', v_bal <> 0), v_uid);
  perform private.write_audit(r.organization_id, v_uid, 'reservation.checked_out', 'reservation', r.id,
    jsonb_build_object('property_id', r.property_id, 'room_id', r.room_id, 'balance_minor', v_bal,
                       'balance_override', v_bal <> 0, 'housekeeping_task_id', v_task));
  return jsonb_build_object('reservation_id', r.id, 'status', 'checked_out', 'balance_minor', v_bal,
                            'housekeeping_task_id', v_task);
end $$;
revoke all on function private.check_out_impl(uuid, boolean) from public, anon;
grant execute on function private.check_out_impl(uuid, boolean) to authenticated;
create function public.check_out(p_reservation_id uuid, p_allow_balance boolean default false)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.check_out_impl(p_reservation_id, p_allow_balance);
$$;
revoke all on function public.check_out(uuid, boolean) from public, anon;
grant execute on function public.check_out(uuid, boolean) to authenticated;

-- ================================================================== folio postings
-- Core posting routine (no client EXECUTE). p_amount is the SIGNED ledger effect.
create function private.post_entry(
  p_folio_id uuid, p_type text, p_category text, p_amount bigint, p_description text, p_method text,
  p_reference text, p_reason text, p_key text, p_roles text[], p_allow_closed boolean, p_audit_action text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_auth();
  f       public.folios;
  v_id    uuid;
  v_old   public.folio_entries;
  v_bal   bigint;
  v_net   bigint;
begin
  select * into f from public.folios where id = p_folio_id for update;
  perform private.authorize(f.organization_id, p_roles, 'folio not found');

  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000000 then
    raise exception 'amount must be between 1 and 100000000 minor units' using errcode = '22023';
  end if;
  if private.looks_like_card_number(p_description) or private.looks_like_card_number(p_reference)
     or private.looks_like_card_number(p_reason) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  if p_key is not null and char_length(p_key) not between 1 and 100 then
    raise exception 'invalid idempotency key' using errcode = '22023';
  end if;
  if p_reference is not null and char_length(p_reference) > 60 then
    raise exception 'reference is too long' using errcode = '22023';
  end if;
  if p_description is null or char_length(btrim(p_description)) not between 1 and 200 then
    raise exception 'description must be 1-200 characters' using errcode = '22023';
  end if;

  -- Idempotent replay: same key + same posting returns the original entry and writes nothing.
  if p_key is not null then
    select * into v_old from public.folio_entries e where e.property_id = f.property_id and e.idempotency_key = p_key;
    if found then
      if v_old.folio_id = f.id and v_old.entry_type = p_type and v_old.amount_minor = p_amount then
        return v_old.id;
      end if;
      raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
    end if;
  end if;

  if f.status = 'closed' and not p_allow_closed then
    raise exception 'folio is closed' using errcode = 'P0001';
  end if;

  v_bal := private.folio_balance(f.id);
  if p_type = 'payment' and (-p_amount) > v_bal then
    raise exception 'payment exceeds the folio balance' using errcode = 'P0001';
  end if;
  if p_type = 'refund' then
    select coalesce(-sum(e.amount_minor), 0) into v_net from public.folio_entries e
     where e.folio_id = f.id and e.entry_type in ('payment','refund');
    if p_amount > v_net then
      raise exception 'refund exceeds the amount paid' using errcode = 'P0001';
    end if;
  end if;

  begin
    insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor,
                                      description, method, reference, reason, idempotency_key, posted_by)
    values (f.organization_id, f.property_id, f.id, p_type, p_category, p_amount, btrim(p_description),
            p_method, p_reference, btrim(p_reason), p_key, v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
  end;

  perform private.write_audit(f.organization_id, v_uid, p_audit_action, 'folio_entry', v_id,
    jsonb_build_object('property_id', f.property_id, 'folio_id', f.id, 'entry_type', p_type, 'category', p_category,
                       'amount_minor', p_amount, 'method', p_method, 'reason', btrim(p_reason)));
  return v_id;
end $$;
revoke all on function private.post_entry(uuid, text, text, bigint, text, text, text, text, text, text[], boolean, text) from public, anon, authenticated;

create function private.post_charge_impl(p_folio_id uuid, p_amount_minor bigint, p_description text, p_category text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_auth();
  if p_category is null or p_category not in ('room','food_beverage','minibar','parking','spa','fee','tax','other') then
    raise exception 'invalid charge category' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'amount must be between 1 and 100000000 minor units' using errcode = '22023';
  end if;
  return private.post_entry(p_folio_id, 'charge', p_category, p_amount_minor, p_description, null, null, null, p_key,
                            array['owner','manager','front_desk','accountant'], false, 'folio.charge_posted');
end $$;
revoke all on function private.post_charge_impl(uuid, bigint, text, text, text) from public, anon;
grant execute on function private.post_charge_impl(uuid, bigint, text, text, text) to authenticated;
create function public.post_charge(p_folio_id uuid, p_amount_minor bigint, p_description text,
                                   p_category text default 'other', p_idempotency_key text default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.post_charge_impl(p_folio_id, p_amount_minor, p_description, p_category, p_idempotency_key);
$$;
revoke all on function public.post_charge(uuid, bigint, text, text, text) from public, anon;
grant execute on function public.post_charge(uuid, bigint, text, text, text) to authenticated;

create function private.record_payment_impl(p_folio_id uuid, p_amount_minor bigint, p_method text, p_reference text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_auth();
  if p_method is null or p_method not in ('cash','card_external','bank_transfer','other') then
    raise exception 'invalid payment method' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'amount must be between 1 and 100000000 minor units' using errcode = '22023';
  end if;
  return private.post_entry(p_folio_id, 'payment', 'payment', -p_amount_minor, 'Payment (' || p_method || ')', p_method,
                            p_reference, null, p_key, array['owner','manager','front_desk','accountant'], true,
                            'folio.payment_recorded');
end $$;
revoke all on function private.record_payment_impl(uuid, bigint, text, text, text) from public, anon;
grant execute on function private.record_payment_impl(uuid, bigint, text, text, text) to authenticated;
create function public.record_payment(p_folio_id uuid, p_amount_minor bigint, p_method text,
                                      p_reference text default null, p_idempotency_key text default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.record_payment_impl(p_folio_id, p_amount_minor, p_method, p_reference, p_idempotency_key);
$$;
revoke all on function public.record_payment(uuid, bigint, text, text, text) from public, anon;
grant execute on function public.record_payment(uuid, bigint, text, text, text) to authenticated;

create function private.record_refund_impl(p_folio_id uuid, p_amount_minor bigint, p_method text, p_reference text, p_reason text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_auth();
  if p_method is null or p_method not in ('cash','card_external','bank_transfer','other') then
    raise exception 'invalid payment method' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'amount must be between 1 and 100000000 minor units' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 200 then
    raise exception 'a reason of 3-200 characters is required' using errcode = '22023';
  end if;
  return private.post_entry(p_folio_id, 'refund', 'refund', p_amount_minor, 'Refund (' || p_method || ')', p_method,
                            p_reference, p_reason, p_key, array['owner','manager','accountant'], true,
                            'folio.refund_recorded');
end $$;
revoke all on function private.record_refund_impl(uuid, bigint, text, text, text, text) from public, anon;
grant execute on function private.record_refund_impl(uuid, bigint, text, text, text, text) to authenticated;
create function public.record_refund(p_folio_id uuid, p_amount_minor bigint, p_method text, p_reason text,
                                     p_reference text default null, p_idempotency_key text default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.record_refund_impl(p_folio_id, p_amount_minor, p_method, p_reference, p_reason, p_idempotency_key);
$$;
revoke all on function public.record_refund(uuid, bigint, text, text, text, text) from public, anon;
grant execute on function public.record_refund(uuid, bigint, text, text, text, text) to authenticated;

-- Manager/accountant correction. Signed: positive increases what the guest owes, negative is a credit.
-- Never an AI tool: adjustments need a human decision (financial-data-integrity skill).
create function private.adjust_folio_impl(p_folio_id uuid, p_amount_minor bigint, p_reason text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_auth();
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 200 then
    raise exception 'a reason of 3-200 characters is required' using errcode = '22023';
  end if;
  return private.post_entry(p_folio_id, 'adjustment', 'adjustment', p_amount_minor, 'Manual adjustment', null, null,
                            p_reason, p_key, array['owner','manager','accountant'], true, 'folio.adjusted');
end $$;
revoke all on function private.adjust_folio_impl(uuid, bigint, text, text) from public, anon;
grant execute on function private.adjust_folio_impl(uuid, bigint, text, text) to authenticated;
create function public.adjust_folio(p_folio_id uuid, p_amount_minor bigint, p_reason text, p_idempotency_key text default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.adjust_folio_impl(p_folio_id, p_amount_minor, p_reason, p_idempotency_key);
$$;
revoke all on function public.adjust_folio(uuid, bigint, text, text) from public, anon;
grant execute on function public.adjust_folio(uuid, bigint, text, text) to authenticated;

-- Read: SECURITY INVOKER, RLS applies (owner/manager/front_desk/accountant only).
create function public.get_folio(p_reservation_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  s public.folio_summary;
begin
  select * into s from public.folio_summary fs where fs.reservation_id = p_reservation_id;
  if not found then
    raise exception 'folio not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'folio', jsonb_build_object('id', s.folio_id, 'reservation_id', s.reservation_id, 'status', s.status, 'currency', s.currency),
    'balance_minor', s.balance_minor, 'charges_minor', s.charges_minor, 'payments_minor', s.payments_minor,
    'refunds_minor', s.refunds_minor, 'adjustments_minor', s.adjustments_minor,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'entry_type', e.entry_type, 'category', e.category, 'amount_minor', e.amount_minor,
               'description', e.description, 'method', e.method, 'reference', e.reference, 'reason', e.reason,
               'posted_by', e.posted_by, 'created_at', e.created_at) order by e.created_at, e.id)
      from public.folio_entries e where e.folio_id = s.folio_id), '[]'::jsonb));
end $$;
revoke all on function public.get_folio(uuid) from public, anon;
grant execute on function public.get_folio(uuid) to authenticated;

-- ================================================================== rooms and housekeeping
create function private.close_room_tasks(p_room uuid, p_types text[], p_uid uuid)
returns void language sql security definer set search_path = '' as $$
  update public.housekeeping_tasks
     set status = 'done', completed_at = now(), completed_by = p_uid, started_at = coalesce(started_at, now())
   where room_id = p_room and task_type = any (p_types) and status <> 'done';
$$;
revoke all on function private.close_room_tasks(uuid, text[], uuid) from public, anon, authenticated;

create function private.update_room_status_impl(p_room_id uuid, p_status text, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := private.require_auth();
  rm       public.rooms;
  v_role   text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into rm from public.rooms where id = p_room_id for update;
  v_role := private.authorize(rm.organization_id, array['owner','manager','front_desk','housekeeping'], 'room not found');
  if p_status is null or p_status not in ('available','dirty','clean','inspected','out_of_order','out_of_service') then
    raise exception 'invalid room status' using errcode = '22023';
  end if;
  if rm.status = 'occupied' then
    raise exception 'room is occupied; use check-out' using errcode = 'P0001';
  end if;
  if rm.status = p_status then
    return rm.status;
  end if;
  if v_role = 'housekeeping' and (rm.status, p_status) not in (('dirty','clean'), ('clean','inspected')) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if p_status in ('out_of_order','out_of_service') then
    if v_reason is null or char_length(v_reason) not between 3 and 200 then
      raise exception 'a reason of 3-200 characters is required' using errcode = '22023';
    end if;
  end if;
  if v_reason is not null and (char_length(v_reason) > 200 or private.looks_like_card_number(v_reason)) then
    raise exception 'invalid reason' using errcode = '22023';
  end if;

  update public.rooms set status = p_status where id = rm.id;
  if p_status = 'clean' then
    perform private.close_room_tasks(rm.id, array['clean'], v_uid);
  elsif p_status = 'inspected' then
    perform private.close_room_tasks(rm.id, array['clean','inspect'], v_uid);
  end if;
  perform private.write_audit(rm.organization_id, v_uid, 'room.status_changed', 'room', rm.id,
    jsonb_build_object('property_id', rm.property_id, 'from', rm.status, 'to', p_status, 'reason', v_reason));
  return p_status;
end $$;
revoke all on function private.update_room_status_impl(uuid, text, text) from public, anon;
grant execute on function private.update_room_status_impl(uuid, text, text) to authenticated;
create function public.update_room_status(p_room_id uuid, p_status text, p_reason text default null)
returns text language sql security invoker set search_path = '' as $$
  select private.update_room_status_impl(p_room_id, p_status, p_reason);
$$;
revoke all on function public.update_room_status(uuid, text, text) from public, anon;
grant execute on function public.update_room_status(uuid, text, text) to authenticated;

create function private.create_housekeeping_task_impl(p_room_id uuid, p_task_type text, p_notes text, p_assigned_to uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := private.require_auth();
  rm     public.rooms;
  v_id   uuid;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  select * into rm from public.rooms where id = p_room_id;
  perform private.authorize(rm.organization_id, array['owner','manager','front_desk','housekeeping'], 'room not found');
  if p_task_type is null or p_task_type not in ('clean','inspect','turndown') then
    raise exception 'invalid task type' using errcode = '22023';
  end if;
  if v_notes is not null and (char_length(v_notes) > 500 or private.looks_like_card_number(v_notes)) then
    raise exception 'invalid notes' using errcode = '22023';
  end if;
  if p_assigned_to is not null and not exists (
       select 1 from public.organization_members m
       where m.organization_id = rm.organization_id and m.user_id = p_assigned_to
         and m.role in ('owner','manager','front_desk','housekeeping')) then
    raise exception 'assignee is not eligible' using errcode = '22023';
  end if;
  if exists (select 1 from public.housekeeping_tasks t where t.room_id = rm.id and t.task_type = p_task_type and t.status <> 'done') then
    raise exception 'an open task of this type already exists for the room' using errcode = 'P0001';
  end if;
  insert into public.housekeeping_tasks (organization_id, property_id, room_id, task_type, assigned_to, notes, created_by)
  values (rm.organization_id, rm.property_id, rm.id, p_task_type, p_assigned_to, v_notes, v_uid) returning id into v_id;
  perform private.write_audit(rm.organization_id, v_uid, 'housekeeping.task_created', 'housekeeping_task', v_id,
    jsonb_build_object('property_id', rm.property_id, 'room_id', rm.id, 'task_type', p_task_type));
  return v_id;
end $$;
revoke all on function private.create_housekeeping_task_impl(uuid, text, text, uuid) from public, anon;
grant execute on function private.create_housekeeping_task_impl(uuid, text, text, uuid) to authenticated;
create function public.create_housekeeping_task(p_room_id uuid, p_task_type text, p_notes text default null, p_assigned_to uuid default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_housekeeping_task_impl(p_room_id, p_task_type, p_notes, p_assigned_to);
$$;
revoke all on function public.create_housekeeping_task(uuid, text, text, uuid) from public, anon;
grant execute on function public.create_housekeeping_task(uuid, text, text, uuid) to authenticated;

create function private.start_housekeeping_task_impl(p_task_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  t     public.housekeeping_tasks;
begin
  select * into t from public.housekeeping_tasks where id = p_task_id for update;
  perform private.authorize(t.organization_id, array['owner','manager','front_desk','housekeeping'], 'task not found');
  if t.status <> 'open' then
    raise exception 'task cannot be started in its current status' using errcode = 'P0001';
  end if;
  update public.housekeeping_tasks set status = 'in_progress', started_at = now(), assigned_to = coalesce(assigned_to, v_uid)
   where id = t.id;
  perform private.write_audit(t.organization_id, v_uid, 'housekeeping.task_started', 'housekeeping_task', t.id,
    jsonb_build_object('property_id', t.property_id, 'room_id', t.room_id));
end $$;
revoke all on function private.start_housekeeping_task_impl(uuid) from public, anon;
grant execute on function private.start_housekeeping_task_impl(uuid) to authenticated;
create function public.start_housekeeping_task(p_task_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.start_housekeeping_task_impl(p_task_id);
$$;
revoke all on function public.start_housekeeping_task(uuid) from public, anon;
grant execute on function public.start_housekeeping_task(uuid) to authenticated;

-- Completing a 'clean' task sets a dirty room to clean; an 'inspect' task sets a dirty/clean room to inspected;
-- 'turndown' changes nothing. Occupied or out-of-service rooms never change status here.
create function private.complete_housekeeping_task_impl(p_task_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  t     public.housekeeping_tasks;
  v_new text;
begin
  select * into t from public.housekeeping_tasks where id = p_task_id for update;
  perform private.authorize(t.organization_id, array['owner','manager','front_desk','housekeeping'], 'task not found');
  if t.status = 'done' then
    raise exception 'task is already completed' using errcode = 'P0001';
  end if;
  update public.housekeeping_tasks
     set status = 'done', completed_at = now(), completed_by = v_uid, started_at = coalesce(started_at, now()),
         assigned_to = coalesce(assigned_to, v_uid)
   where id = t.id;
  if t.task_type = 'clean' then
    update public.rooms set status = 'clean' where id = t.room_id and status = 'dirty' returning status into v_new;
  elsif t.task_type = 'inspect' then
    update public.rooms set status = 'inspected' where id = t.room_id and status in ('dirty','clean') returning status into v_new;
  end if;
  perform private.write_audit(t.organization_id, v_uid, 'housekeeping.task_completed', 'housekeeping_task', t.id,
    jsonb_build_object('property_id', t.property_id, 'room_id', t.room_id, 'task_type', t.task_type, 'room_status', v_new));
end $$;
revoke all on function private.complete_housekeeping_task_impl(uuid) from public, anon;
grant execute on function private.complete_housekeeping_task_impl(uuid) to authenticated;
create function public.complete_housekeeping_task(p_task_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.complete_housekeeping_task_impl(p_task_id);
$$;
revoke all on function public.complete_housekeeping_task(uuid) from public, anon;
grant execute on function public.complete_housekeeping_task(uuid) to authenticated;
