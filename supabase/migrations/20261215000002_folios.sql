-- HotelSync Phase 4 / migration 2: guest folios as an append-only ledger (integer minor units, signed).
-- Sign convention: amount_minor is the effect on what the guest owes. balance = sum(amount_minor);
-- positive = guest owes the hotel. charge > 0, payment < 0, refund > 0 (money returned), adjustment +/-.
-- No card numbers or CVV are stored anywhere; payments carry a method and an external reference only.

create table public.folios (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id     uuid not null,
  reservation_id  uuid not null,
  currency        char(3) not null check (currency ~ '^[A-Z]{3}$'),
  status          text not null default 'open' check (status in ('open','closed')),
  opened_at       timestamptz not null default now(),
  closed_at       timestamptz,
  check ((status = 'closed') = (closed_at is not null)),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (reservation_id, property_id) references public.reservations (id, property_id),
  unique (reservation_id),
  unique (id, property_id)
);
create index folios_org_idx on public.folios (organization_id);
create index folios_property_status_idx on public.folios (property_id, status);

create table public.folio_entries (
  id              uuid primary key default gen_random_uuid(),
  seq             bigint generated always as identity,  -- stable posting order (created_at ties inside one transaction)
  organization_id uuid not null,
  property_id     uuid not null,
  folio_id        uuid not null,
  entry_type      text not null check (entry_type in ('charge','payment','adjustment','refund')),
  category        text not null,
  amount_minor    bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 100000000),
  description     text not null check (char_length(btrim(description)) between 1 and 200),
  method          text check (method in ('cash','card_external','bank_transfer','other')),
  reference       text check (char_length(reference) <= 60),
  reason          text check (char_length(btrim(reason)) between 3 and 200),
  idempotency_key text check (char_length(idempotency_key) between 1 and 100),
  posted_by       uuid,
  created_at      timestamptz not null default now(),
  foreign key (property_id, organization_id) references public.properties (id, organization_id) on delete cascade,
  foreign key (folio_id, property_id) references public.folios (id, property_id),
  -- sign and category per entry type
  constraint folio_entries_type_rules check (
    (entry_type = 'charge'     and amount_minor > 0 and category in ('room','food_beverage','minibar','parking','spa','fee','tax','other'))
 or (entry_type = 'payment'    and amount_minor < 0 and category = 'payment')
 or (entry_type = 'refund'     and amount_minor > 0 and category = 'refund')
 or (entry_type = 'adjustment' and category = 'adjustment')),
  constraint folio_entries_method_rule check ((entry_type in ('payment','refund')) = (method is not null)),
  constraint folio_entries_reason_rule check (entry_type not in ('adjustment','refund') or reason is not null),
  -- Never store a card number: reject any run of 13+ digits (optionally separated) in free-text fields.
  constraint folio_entries_no_card_number check (
    coalesce(description, '') !~ '(\d[ -]?){13,}'
    and coalesce(reference, '') !~ '(\d[ -]?){13,}'
    and coalesce(reason, '')    !~ '(\d[ -]?){13,}')
);
create index folio_entries_org_idx on public.folio_entries (organization_id);
create index folio_entries_folio_idx on public.folio_entries (folio_id, seq);
create unique index folio_entries_idem_idx on public.folio_entries (property_id, idempotency_key)
  where idempotency_key is not null;

create trigger folio_entries_no_update before update or delete on public.folio_entries
  for each row execute function private.deny_modification();
create trigger folio_entries_no_truncate before truncate on public.folio_entries
  for each statement execute function private.deny_modification();

-- Authoritative balance (server-side SQL; never computed by the browser or an AI).
create function private.folio_balance(p_folio uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.amount_minor), 0)::bigint from public.folio_entries e where e.folio_id = p_folio;
$$;
revoke all on function private.folio_balance(uuid) from public, anon, authenticated;

alter table public.folios        enable row level security;
alter table public.folio_entries enable row level security;
revoke all on public.folios, public.folio_entries from anon, authenticated;
grant select on public.folios, public.folio_entries to authenticated;
create policy folios_select on public.folios for select to authenticated
  using ((select private.can_read_guest_data(organization_id)));
create policy folio_entries_select on public.folio_entries for select to authenticated
  using ((select private.can_read_guest_data(organization_id)));

create view public.folio_summary with (security_invoker = true) as
  select f.id as folio_id, f.organization_id, f.property_id, f.reservation_id, f.status, f.currency,
         coalesce(sum(e.amount_minor), 0)::bigint                                          as balance_minor,
         coalesce(sum(e.amount_minor) filter (where e.entry_type = 'charge'), 0)::bigint     as charges_minor,
         coalesce(-sum(e.amount_minor) filter (where e.entry_type = 'payment'), 0)::bigint   as payments_minor,
         coalesce(sum(e.amount_minor) filter (where e.entry_type = 'refund'), 0)::bigint     as refunds_minor,
         coalesce(sum(e.amount_minor) filter (where e.entry_type = 'adjustment'), 0)::bigint as adjustments_minor
  from public.folios f left join public.folio_entries e on e.folio_id = f.id
  group by f.id;
revoke all on public.folio_summary from public, anon, authenticated;
grant select on public.folio_summary to authenticated;
