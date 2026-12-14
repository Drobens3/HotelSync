-- HotelSync Phase 4 / migration 3: housekeeping tasks and reservation history.
-- Housekeeping tasks carry no guest data (ADR-014); keep notes free of guest identity and card numbers.

create table public.housekeeping_tasks (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  room_id         uuid not null,
  task_type       text not null check (task_type in ('clean','inspect','turndown')),
  status          text not null default 'open' check (status in ('open','in_progress','done')),
  assigned_to     uuid references auth.users (id) on delete set null,
  notes           text check (notes is null or (char_length(notes) <= 500 and notes !~ '(\d[ -]?){13,}')),
  created_by      uuid,
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  completed_at    timestamptz,
  completed_by    uuid,
  check ((status = 'done') = (completed_at is not null)),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (room_id, property_id) references public.rooms (id, property_id)
);
create index housekeeping_tasks_org_idx on public.housekeeping_tasks (organization_id);
create index housekeeping_tasks_property_status_idx on public.housekeeping_tasks (property_id, status);
create index housekeeping_tasks_room_idx on public.housekeeping_tasks (room_id, property_id);
create index housekeeping_tasks_assignee_idx on public.housekeeping_tasks (assigned_to) where assigned_to is not null;
-- At most one unfinished task per room and type.
create unique index housekeeping_tasks_one_open_idx on public.housekeeping_tasks (room_id, task_type) where status <> 'done';

create table public.reservation_history (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  reservation_id  uuid not null,
  action          text not null check (action in ('created','room_assigned','checked_in','checked_out','cancelled','no_show')),
  from_status     text,
  to_status       text,
  details         jsonb not null default '{}'::jsonb,
  actor_id        uuid,
  created_at      timestamptz not null default now(),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (reservation_id, property_id) references public.reservations (id, property_id)
);
create index reservation_history_org_idx on public.reservation_history (organization_id);
create index reservation_history_res_idx on public.reservation_history (reservation_id, created_at);
create trigger reservation_history_no_update before update or delete on public.reservation_history
  for each row execute function private.deny_modification();
create trigger reservation_history_no_truncate before truncate on public.reservation_history
  for each statement execute function private.deny_modification();

alter table public.housekeeping_tasks enable row level security;
alter table public.reservation_history enable row level security;
revoke all on public.housekeeping_tasks, public.reservation_history from anon, authenticated;
grant select on public.housekeeping_tasks, public.reservation_history to authenticated;
create policy housekeeping_tasks_select on public.housekeeping_tasks for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy reservation_history_select on public.reservation_history for select to authenticated
  using ((select private.can_read_guest_data(organization_id)));
