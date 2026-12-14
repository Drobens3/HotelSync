-- HotelSync Phase 3 / migration 3: properties, room types, rooms, guests, reservations, audit log.
-- Tenant integrity: every child row has composite FKs so that organization_id, property_id and
-- referenced rows (room type, room, guest) are guaranteed to belong to the same tenant/property.

create table public.properties (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 2 and 120),
  timezone        text not null,
  currency        char(3) not null check (currency ~ '^[A-Z]{3}$'),
  latitude        numeric(9,6) check (latitude  between -90  and 90),
  longitude       numeric(9,6) check (longitude between -180 and 180),
  address         text,
  city            text,
  country         text,
  total_rooms     integer not null default 0 check (total_rooms >= 0),
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, organization_id),
  check ((latitude is null) = (longitude is null))
);
create index properties_org_idx on public.properties (organization_id);

-- IANA timezone must exist in pg_timezone_names (a CHECK cannot query a catalog view).
create function private.validate_property_timezone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'invalid timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.validate_property_timezone() from public, anon, authenticated;
create trigger properties_validate_timezone
  before insert or update of timezone on public.properties
  for each row execute function private.validate_property_timezone();
create trigger properties_touch before update on public.properties
  for each row execute function private.touch_updated_at();

create table public.room_types (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  code            text not null check (code ~ '^[A-Z0-9]{2,10}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  base_rate_minor bigint not null check (base_rate_minor >= 0),
  max_occupancy   integer not null check (max_occupancy between 1 and 12),
  created_at      timestamptz not null default now(),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  unique (property_id, code),
  unique (id, property_id)
);
create index room_types_org_idx on public.room_types (organization_id);

create table public.rooms (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  room_type_id    uuid not null,
  number          text not null check (char_length(number) between 1 and 10),
  floor           integer not null check (floor between -5 and 200),
  status          text not null default 'available'
                  check (status in ('available','occupied','dirty','clean','inspected','out_of_order','out_of_service')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (room_type_id, property_id) references public.room_types (id, property_id),
  unique (property_id, number),
  unique (id, property_id)
);
create index rooms_org_idx on public.rooms (organization_id);
create index rooms_room_type_idx on public.rooms (room_type_id, property_id);
create index rooms_property_status_idx on public.rooms (property_id, status);
create trigger rooms_touch before update on public.rooms
  for each row execute function private.touch_updated_at();

-- Keep properties.total_rooms in step with rooms (security definer: managers cannot write that column).
create function private.sync_total_rooms()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.properties set total_rooms = (select count(*) from public.rooms where property_id = new.property_id)
  where id = new.property_id;
  return null;
end $$;
revoke all on function private.sync_total_rooms() from public, anon, authenticated;
create trigger rooms_sync_total after insert on public.rooms
  for each row execute function private.sync_total_rooms();

create table public.guests (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  first_name      text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name       text not null check (char_length(btrim(last_name)) between 1 and 80),
  email           text check (email is null or (char_length(email) <= 254 and email like '%_@_%')),
  phone           text check (phone is null or char_length(phone) <= 40),
  vip             boolean not null default false,
  notes           text check (notes is null or char_length(notes) <= 2000),
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  unique (id, property_id)
);
create index guests_org_idx on public.guests (organization_id);
create index guests_property_name_idx on public.guests (property_id, last_name, first_name);
create trigger guests_touch before update on public.guests
  for each row execute function private.touch_updated_at();

create table public.reservations (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  property_id       uuid not null,
  confirmation_code text not null check (confirmation_code ~ '^[A-Z0-9-]{4,24}$'),
  guest_id          uuid not null,
  room_type_id      uuid not null,
  room_id           uuid,
  check_in          date not null,
  check_out         date not null,
  status            text not null default 'confirmed'
                    check (status in ('pending','confirmed','checked_in','checked_out','cancelled','no_show')),
  adults            integer not null default 1 check (adults between 1 and 12),
  children          integer not null default 0 check (children between 0 and 12),
  total_minor       bigint not null check (total_minor >= 0),
  currency          char(3) not null check (currency ~ '^[A-Z]{3}$'),
  source            text not null default 'direct' check (char_length(source) between 1 and 40),
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (check_out > check_in),
  check (status <> 'checked_in' or room_id is not null),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (guest_id, property_id) references public.guests (id, property_id),
  foreign key (room_type_id, property_id) references public.room_types (id, property_id),
  -- MATCH SIMPLE: not enforced while room_id is null (unassigned reservation), enforced once assigned.
  foreign key (room_id, property_id) references public.rooms (id, property_id),
  unique (property_id, confirmation_code),
  -- Double-booking prevention: half-open [check_in, check_out) so same-day turnover is allowed.
  constraint reservations_no_room_overlap exclude using gist (
    room_id with =,
    daterange(check_in, check_out, '[)') with &&
  ) where (room_id is not null and status in ('pending','confirmed','checked_in'))
);
create index reservations_org_idx on public.reservations (organization_id);
create index reservations_property_dates_idx on public.reservations (property_id, check_in, check_out);
create index reservations_property_status_idx on public.reservations (property_id, status);
create index reservations_guest_idx on public.reservations (guest_id, property_id);
create index reservations_room_type_idx on public.reservations (room_type_id, property_id);
create index reservations_room_idx on public.reservations (room_id, property_id) where room_id is not null;
create trigger reservations_touch before update on public.reservations
  for each row execute function private.touch_updated_at();

-- Allowed status transitions (skill hotel-business-workflows). Terminal states cannot change.
create function private.guard_reservation_transition()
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
  raise exception 'illegal reservation status transition: % -> %', old.status, new.status
    using errcode = 'P0001';
end $$;
revoke all on function private.guard_reservation_transition() from public, anon, authenticated;
create trigger reservations_guard_transition before update of status on public.reservations
  for each row execute function private.guard_reservation_transition();

-- Append-only audit log. organization_id is NULL for platform events (e.g. super_admin promotion).
-- actor_id has no FK on purpose: the log must survive deletion of the user.
create table public.audit_logs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id),
  actor_id        uuid,
  action          text not null check (char_length(action) between 1 and 80),
  entity          text not null check (char_length(entity) between 1 and 80),
  entity_id       uuid,
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);

create function private.audit_logs_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end $$;
revoke all on function private.audit_logs_immutable() from public, anon, authenticated;
create trigger audit_logs_no_update before update or delete on public.audit_logs
  for each row execute function private.audit_logs_immutable();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function private.audit_logs_immutable();
