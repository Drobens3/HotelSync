-- HotelSync Phase 4 / migration 6: demo data gets folios, payments and housekeeping tasks.
-- The Phase 3 seed keeps working unchanged: it is renamed and a new seed_demo_property runs it, then the operational data.

alter function private.seed_demo_property(uuid, uuid) rename to seed_demo_base;

create function private.seed_demo_operations(p_org uuid, p_property uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- One folio per in-house or departed stay: open for checked_in, closed for checked_out.
  insert into public.folios (organization_id, property_id, reservation_id, currency, status, closed_at)
  select r.organization_id, r.property_id, r.id, r.currency,
         case when r.status = 'checked_in' then 'open' else 'closed' end,
         case when r.status = 'checked_in' then null else now() end
  from public.reservations r
  where r.property_id = p_property and r.status in ('checked_in','checked_out');

  -- Room charges: one per night, exactly like check_in() posts them (total split without losing cents).
  insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor,
                                    description, idempotency_key)
  select r.organization_id, r.property_id, f.id, 'charge', 'room',
         r.total_minor / (r.check_out - r.check_in) + case when n < r.total_minor % (r.check_out - r.check_in) then 1 else 0 end,
         'Room charge ' || to_char(r.check_in + n, 'YYYY-MM-DD'),
         'room:' || r.id::text || ':' || to_char(r.check_in + n, 'YYYY-MM-DD')
  from public.reservations r
  join public.folios f on f.reservation_id = r.id
  cross join lateral generate_series(0, r.check_out - r.check_in - 1) n
  where r.property_id = p_property and r.total_minor > 0;

  -- Incidental charges on some in-house folios.
  insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description)
  select s.organization_id, s.property_id, s.folio_id, 'charge',
         case when s.k = 4 then 'minibar' else 'parking' end,
         case when s.k = 4 then 1850 else 3500 end,
         case when s.k = 4 then 'Minibar (demo)' else 'Parking (demo)' end
  from (select r.organization_id, r.property_id, f.id as folio_id,
               (row_number() over (order by r.confirmation_code))::int % 6 as k
        from public.reservations r join public.folios f on f.reservation_id = r.id
        where r.property_id = p_property and r.status = 'checked_in') s
  where s.k in (4, 5);

  -- Payments: departed stays are settled in full; in-house stays have a deposit, partial, full or no payment.
  insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor,
                                    description, method, reference)
  select s.organization_id, s.property_id, s.folio_id, 'payment', 'payment', -s.pay,
         'Payment (' || s.method || ')', s.method, 'DEMO-' || s.code
  from (
    select x.organization_id, x.property_id, x.folio_id, x.code,
           (array['cash','card_external','bank_transfer'])[x.rn % 3 + 1] as method,
           case
             when x.status = 'checked_out' then x.total_minor
             when x.rn % 6 in (0, 1) then least(x.total_minor, x.total_minor / x.nights)   -- first-night deposit
             when x.rn % 6 = 2 then x.total_minor                                          -- paid in full
             when x.rn % 6 = 3 then x.total_minor / 2                                      -- partial
             else 0
           end as pay
    from (
      select r.organization_id, r.property_id, f.id as folio_id, r.confirmation_code as code, r.status, r.total_minor,
             (r.check_out - r.check_in) as nights,
             (row_number() over (order by r.confirmation_code))::int as rn
      from public.reservations r
      join public.folios f on f.reservation_id = r.id
      where r.property_id = p_property
    ) x
  ) s
  where s.pay > 0;

  -- Housekeeping: dirty rooms need cleaning (some already in progress); clean rooms await inspection.
  insert into public.housekeeping_tasks (organization_id, property_id, room_id, task_type, status, started_at, notes)
  select p_org, p_property, s.id,
         case when s.status = 'dirty' then 'clean' else 'inspect' end,
         case when s.status = 'dirty' and s.rn % 3 = 0 then 'in_progress' else 'open' end,
         case when s.status = 'dirty' and s.rn % 3 = 0 then now() else null end,
         case when s.status = 'dirty' then 'Departure clean (demo)' else 'Inspection (demo)' end
  from (select r.id, r.status, (row_number() over (order by r.number))::int as rn
        from public.rooms r where r.property_id = p_property and r.status in ('dirty','clean')) s;
end $$;
revoke all on function private.seed_demo_operations(uuid, uuid) from public, anon, authenticated;

create function private.seed_demo_property(p_org uuid, p_property uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_demo_base(p_org, p_property);
  perform private.seed_demo_operations(p_org, p_property);
end $$;
revoke all on function private.seed_demo_property(uuid, uuid) from public, anon, authenticated;
