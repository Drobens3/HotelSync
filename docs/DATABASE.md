# HotelSync database (Phase 3, 4 and 10)

Owner: Ellis (database-engineer). Contract: `docs/ARCHITECTURE.md` sections 3-5; ADR-010, ADR-011, ADR-012.
Engine: Supabase local stack, PostgreSQL 17. Migrations: `supabase/migrations/2026121400000N_*.sql` (Phase 3) and `supabase/migrations/2026121500000N_*.sql` (Phase 4: PII lockdown, folios, housekeeping, workflow RPCs, AI usage, demo operations). Phase 10 adds `20261220000001_operations_expansion.sql` (work orders, inventory, staff shifts, forecast, analytics; see "Operations expansion" below).

## Conventions
UUID keys (`gen_random_uuid()`), `timestamptz` (UTC), stay dates are `date` in the property timezone, money is `bigint` minor units plus `char(3)` currency. No client can DELETE anything; clients never get table-wide UPDATE (column-level grants only).

## ER diagram
```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "trigger"
  AUTH_USERS ||--o{ ORGANIZATION_MEMBERS : "belongs"
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
  ORGANIZATIONS ||--o{ PROPERTIES : owns
  PROPERTIES ||--o{ ROOM_TYPES : has
  PROPERTIES ||--o{ ROOMS : has
  ROOM_TYPES ||--o{ ROOMS : classifies
  PROPERTIES ||--o{ GUESTS : has
  PROPERTIES ||--o{ RESERVATIONS : has
  GUESTS ||--o{ RESERVATIONS : books
  ROOM_TYPES ||--o{ RESERVATIONS : requested
  ROOMS |o--o{ RESERVATIONS : assigned
  ORGANIZATIONS |o--o{ AUDIT_LOGS : "org events (null = platform)"
  RESERVATIONS ||--o| FOLIOS : "opened at check-in"
  FOLIOS ||--o{ FOLIO_ENTRIES : "append-only ledger"
  RESERVATIONS ||--o{ RESERVATION_HISTORY : logs
  ROOMS ||--o{ HOUSEKEEPING_TASKS : needs
  ORGANIZATIONS |o--o{ AI_USAGE : "hotel agents (null = dev agents)"
  ROOMS |o--o{ MAINTENANCE_WORK_ORDERS : "optional room"
  PROPERTIES ||--o{ INVENTORY_ITEMS : stocks
  INVENTORY_ITEMS ||--o{ INVENTORY_MOVEMENTS : "append-only ledger"
  PROPERTIES ||--o{ STAFF_SHIFTS : schedules
  ORGANIZATION_MEMBERS ||--o{ STAFF_SHIFTS : works
```

## Tables
| Table | Purpose / key rules |
|---|---|
| `profiles` | `id`→auth.users, `display_name` (<=80), `platform_role` user/super_admin, `created_at`. Created by trigger `on_auth_user_created`. |
| `organizations` | `name`, unique `slug`, `created_by`. Created only by `create_organization`. |
| `organization_members` | PK(org,user), `role` owner/manager/front_desk/housekeeping/accountant/viewer. Trigger keeps at least one owner; trigger `organization_members_audit` writes `member.added` / `member.role_changed` / `member.removed` audit rows (actor = `auth.uid()`, details user_id + old/new role). |
| `properties` | name, `timezone` (validated against `pg_timezone_names` by trigger), `currency` `^[A-Z]{3}$`, lat/lon range checks (both or neither), address, city, country, `total_rooms` (maintained by trigger; not client-insertable), `is_demo` (set only by the definer seeding path; not client-insertable). `unique(id, organization_id)`. |
| `room_types` | `unique(property_id, code)`, `base_rate_minor >= 0`, `max_occupancy`. |
| `rooms` | `unique(property_id, number)`, status available/occupied/dirty/clean/inspected/out_of_order/out_of_service. |
| `guests` | PII (demo = fictional, example.com), `is_demo`. |
| `reservations` | statuses pending/confirmed/checked_in/checked_out/cancelled/no_show; `check_out > check_in`; money >= 0; `checked_in` requires a room; `unique(property_id, confirmation_code)`; exclusion constraint `reservations_no_room_overlap` (`room_id =`, `daterange(check_in, check_out, '[)') &&`, only pending/confirmed/checked_in and room assigned). `total_minor` and `currency` are not client-updatable (column grant removed); trigger `reservations_force_currency` rejects any insert/update whose currency differs from the property's. Status-transition trigger allows only pending->confirmed/cancelled/no_show, confirmed->checked_in/cancelled/no_show, checked_in->checked_out. |
| `folios` | One per reservation (`unique(reservation_id)`), opened by `check_in`, closed by `check_out`. `status` open/closed, `currency` = property currency. Clients: SELECT only. |
| `folio_entries` | Append-only ledger (UPDATE/DELETE/TRUNCATE raise `folio_entries is append-only`; clients have no write privilege). `amount_minor` is a signed bigint, `balance = sum(amount_minor)`, positive = guest owes: charge > 0, payment < 0, refund > 0, adjustment +/-. `entry_type` charge/payment/adjustment/refund, `category`, `description`, payment `method` (cash/card_external/bank_transfer/other), `reference`, `reason`, `idempotency_key` (unique per property), `posted_by`, `seq` (posting order). CHECK `folio_entries_no_card_number` rejects any run of 13+ digits (single space or dash separators) in description/reference/reason as a last backstop; the RPCs apply the stronger `private.looks_like_card_number` first (other separators, Luhn, cvv patterns, see Phase 10 review fixes). No card number, CVV or card data is stored anywhere. |
| `reservation_history` | Append-only; one row per workflow step (created, room_assigned, checked_in, checked_out, cancelled, no_show) with from/to status, details and actor. |
| `housekeeping_tasks` | room, `task_type` clean/inspect/turndown, `status` open/in_progress/done, `assigned_to`, `notes`, created/started/completed. At most one unfinished task per room and type. Contains no guest data. |
| `ai_usage` | USD-micros ledger for AI budget checks: `agent_kind` hotel (organization required) or dev (organization null), `agent_id`, `model`, tokens, `cost_usd_micros`. Rows are written only through `public.reserve_ai_usage` / `public.settle_ai_usage`, which needs a server HMAC signature (ADR-016), or by the definer `private.record_ai_usage`, which clients cannot execute. `nonce` is unique, which blocks replay. |
| `maintenance_work_orders` | Phase 10. `room_id` optional (composite FK to the property), `title` 1-120, `description` <= 2000, `category` plumbing/electrical/hvac/furniture/appliance/safety/cleaning/other, `priority` low/normal/high/urgent, `status` open/in_progress/on_hold/resolved/cancelled (trigger enforces the transition table), `reported_by`, `assigned_to` (composite FK to `organization_members`, so the assignee must belong to the organization), `resolution_note` <= 1000, `resolved_at` (set only when resolved). CHECK `work_orders_no_card_number`. No guest columns. |
| `inventory_items` | Phase 10. `sku` unique per property (stored upper case, `[A-Z0-9][A-Z0-9._-]{0,39}`), `name`, `unit`, `category`, `reorder_level >= 0`, `par_level >= reorder_level`, `active`. |
| `inventory_movements` | Phase 10. Append-only ledger (UPDATE/DELETE/TRUNCATE raise `inventory_movements is append-only`). `delta` non-zero integer, `reason` receipt/usage/adjustment/waste/count (receipt > 0, usage and waste < 0, adjustment and count signed), `note` <= 200 without card numbers, `unit_cost_minor >= 0` nullable, `currency` = property currency, `idempotency_key` unique per organization, `created_by`, `seq`. Stock on hand = `sum(delta)`. |
| `staff_shifts` | Phase 10. `user_id` is an organization member (composite FK, cascade on member removal), `department` front_desk/housekeeping/maintenance/management/food_beverage/other, `shift_date`, `starts_at`/`ends_at` (`time`; `ends_at <= starts_at` means the next day, at most 16 hours, never zero), `status` scheduled/cancelled. Generated `starts_local`/`ends_local` (timestamp without time zone, wall clock of the property) feed the exclusion constraint `staff_shifts_no_overlap` (same property, same member, `tsrange(starts_local, ends_local, '[)')`, scheduled shifts only). |
| `audit_logs` | append-only (update/delete/truncate trigger raises). `organization_id` null for platform events. `actor_id` has no FK so the log survives user deletion. |

Tenant integrity: every child has composite FKs `(property_id, organization_id)` -> `properties(id, organization_id)`; room type, room and guest references are `(id, property_id)` composite FKs. A forged `organization_id` or a cross-property reference is rejected by the database, not only by RLS.

Indexes: every `organization_id`; `(property_id, check_in, check_out)`, `(property_id, status)`, room/guest/room_type FKs, `organization_members(user_id)`, `audit_logs(organization_id, created_at desc)`, GiST index from the exclusion constraint.

## RLS matrix
All policies are `to authenticated`, helpers wrapped in `(select private.…)`. `anon` has no privilege on any table, view or function. S = select, I = insert, U = update (column list in brackets), - = no access. Nobody has DELETE. **PII roles** = owner, manager, front_desk, accountant (ADR-014); `private.can_read_guest_data(org)` implements this list.

| Table / view | owner | manager | front_desk | accountant | housekeeping | viewer |
|---|---|---|---|---|---|---|
| profiles (own row only) | S, U[display_name] | same | same | same | same | same |
| organizations | S, U[name] | S, U[name] | S | S | S | S |
| organization_members | S, I, U[role] | S, I/U non-owner roles | S | S | S | S |
| properties | S, I, U[name,timezone,lat,lon,address,city,country] | same | S | S | S | S |
| room_types | S, I, U[name,base_rate_minor,max_occupancy] | same | S | S | S | S |
| rooms | S, I | S, I | S | S | S | S |
| **guests** | S, I, U[names,email,phone,vip,notes] | same | same | S | **-** | **-** |
| **reservations** | S | S | S | S | **-** | **-** |
| **room_stays** (view, no guest/money columns) | S | S | S | S | S | S |
| folios, folio_entries, folio_summary (view), reservation_history | S | S | S | S | - | - |
| housekeeping_tasks | S | S | S | S | S | S |
| maintenance_work_orders, inventory_items | S | S | S | S | S | S |
| inventory_movements (unit costs) | S | S | S | S | **-** | S |
| staff_shifts | S (all) | S (all) | S (own) | S (own) | S (own) | S (own) |
| audit_logs | S | S | S | S | **-** | **-** (migration `20261218000001`, Vera M3) |
| ai_usage | S (org rows) | S (org rows) | S (org rows) | S (org rows) | S (org rows) | S (org rows); super_admin also S on `dev` rows |

Writes: there is **no client INSERT/UPDATE on `reservations`, `rooms.status`, `folios`, `folio_entries`, `housekeeping_tasks`, `reservation_history`, `ai_usage`, `maintenance_work_orders`, `inventory_items`, `inventory_movements`, `staff_shifts`**. Everything goes through the RPCs below, so pricing, state transitions, folio postings, history and audit rows cannot be bypassed. (Phase 4 also removed the client UPDATE on reservations and rooms that Phase 3 had granted.)

`public.room_stays` shows stays without guest identity to every member (columns: id, organization_id, property_id, room_type_id, room_id, check_in, check_out, status, adults, children). It is deliberately not `security_invoker` because the base table is RLS-restricted; it filters with `private.is_org_member` itself and uses `security_barrier`. The Supabase "security definer view" lint is expected for this view.

Non-members see zero rows of any tenant table. `private.*` is not exposed through the Data API (`api.schemas` = public, graphql_public) and `anon`/PUBLIC hold no EXECUTE on any function in `public` or `private`.

## RPC reference
| Function | Security | Behaviour |
|---|---|---|
| `public.create_organization(p_org_name, p_property_name, p_timezone, p_currency, p_with_demo_data default false) returns uuid` | invoker wrapper -> `private.create_organization_impl` (definer) | Requires `auth.uid()`. Trims and validates names (2-120 chars), timezone (must exist in `pg_timezone_names`), currency (upper-cased, 3 letters). At most 3 organizations per creator (per-user advisory lock). Creates org with unique slug (`<name>-<8 hex>`), owner membership, first property, audit rows. With `p_with_demo_data = true` the given org and property names are kept, but location (Miami Beach, 25.7907 / -80.1300), timezone `America/New_York` and currency `USD` are forced, because seeded rates and dates are USD / New York. |
| `public.get_dashboard(p_property_id uuid, p_business_date date default null) returns jsonb` | invoker wrapper -> `private.get_dashboard_impl` (definer, membership checked) | JSON as in ARCHITECTURE section 5. `null` date = today in the property timezone. Raises `property not found` (SQLSTATE P0002) if the property does not exist or is not visible. |

Formula decisions where the contract left room: `occupancy.occupied` = rooms with status `occupied`; `percent` = `round(occupied*100/sellable, 1)` (0-100 scale, 0.0 if nothing sellable). `arrivals.expected` = `check_in = d` and status pending/confirmed/checked_in/checked_out (cancelled and no_show excluded); `arrivals.checked_in` = same date, status checked_in/checked_out. `departures.expected` = `check_out = d` and status checked_in/checked_out; `departures.checked_out` = status checked_out. `in_house`, revenue, ADR and RevPAR follow ARCHITECTURE section 5 exactly (integer division).

Errors the SPA can show (message text): `authentication required` (28000), `organization name must be 2-120 characters`, `property name must be 2-120 characters`, `invalid timezone` (fixed text, no reflected input), `invalid currency (expected a 3-letter ISO 4217 code)` (all 22023), `You have reached the maximum of 3 organizations per user` (P0001), `property not found` (P0002).

### Demo data (`private.seed_demo_property`, no client EXECUTE)
150 rooms on floors 1-10 (101-115 ... 1001-1015), 5 room types (STQ 129.00, STK 149.00, DLX 189.00, JRS 249.00, STE 349.00 USD), 40 fictional guests (`@example.com`, phones `+1-555-01xx`), 182 reservations relative to the property's current date: in-house, departing today, checked out today, arrivals today (some checked in), same-day turnover, cancelled, no-show, future confirmed, past history, and 12 unassigned. 3 rooms are out of order/service. Room status is consistent with reservations (96 occupied rooms = 96 checked-in reservations not yet past check-out). Phase 4 adds (in `private.seed_demo_operations`): a folio per in-house (open, 96) and departed (closed) stay with one room charge per night summing to the reservation total, minibar/parking charges on some in-house folios, payments (departed stays paid in full; in-house stays unpaid, deposit, partial or fully paid), and housekeeping tasks (a `clean` task per dirty room, some in progress; an `inspect` task per clean room). Deterministic apart from dates and ids.

## RPC contract (Phase 4)
Call with supabase-js `supabase.rpc(name, { p_... })` using the signed-in user's JWT (named parameters). All functions are `security invoker` wrappers in `public` over `security definer` implementations in `private` (ADR-011), require a signed-in user, are not executable by `anon`, and write `audit_logs` rows (reads excepted). Errors arrive as PostgREST errors; branch on the **message text** (fixed strings, no user input reflected) and the SQLSTATE `code`.

Error classes: `28000` authentication required; `P0002` not found (a non-member gets the same message as a missing id, so ids cannot be probed); `42501` insufficient privileges (member with the wrong role); `22023` invalid input; `P0001` business rule violated. Roles: FO = owner, manager, front_desk. Money is integer minor units (USD cents) in the property currency. Dates are `YYYY-MM-DD` in the property timezone. "Business date" = today in the property timezone.

### Availability and reservations
| Function | Roles | Returns |
|---|---|---|
| `search_availability(p_property_id uuid, p_check_in date, p_check_out date)` | any member | rows `(room_type_id uuid, code text, name text, available int, nightly_rate_minor bigint, total_minor bigint)`, ordered by rate. `available` = min over the nights of (sellable rooms of the type - active reservations of the type); rooms currently out_of_order/out_of_service are not counted; never negative. `nightly_rate_minor` = `room_types.base_rate_minor`; `total_minor` = rate x nights. |
| `create_reservation(p_property_id uuid, p_room_type_id uuid, p_check_in date, p_check_out date, p_adults int default 1, p_children int default 0, p_guest jsonb default null, p_guest_id uuid default null, p_room_id uuid default null, p_source text default 'direct')` | FO | `uuid` reservation id. Exactly one of `p_guest` (`{"first_name","last_name","email"?,"phone"?}`, creates a guest) or `p_guest_id` (existing guest of the property). Total is computed on the server as nights x base rate; status `confirmed`; code `HS-XXXXXXXX`. `p_source` in direct, phone, walk_in, booking_site, corporate, other. Takes a per-room-type advisory lock so concurrent bookings cannot oversell. |
| `cancel_reservation(p_reservation_id uuid, p_reason text)` | FO | `void`. pending/confirmed only. Reason 3-200 chars. |
| `assign_room(p_reservation_id uuid, p_room_id uuid)` | FO | `void`. pending/confirmed only; room must be of the reserved room type (no upgrades yet) and not out of service; the exclusion constraint rejects overlaps. |
| `mark_no_show(p_reservation_id uuid)` | FO | `void`. pending/confirmed, business date >= check_in. |
| `check_in(p_reservation_id uuid, p_room_id uuid default null, p_override boolean default false)` | FO; `p_override` owner/manager only | `uuid` folio id. Needs a `confirmed` reservation, business date = check_in, and a room (given or assigned) of the right type with status available/clean/inspected. Sets reservation `checked_in`, room `occupied`, opens the folio and **posts one `room` charge per night** (description `Room charge YYYY-MM-DD`, idempotency key `room:<reservation>:<date>`); total_minor is split with the remainder cents on the first nights so the sum equals `total_minor` exactly. `p_override = true` (manager/owner) allows early/late arrival (any date before check_out) and a dirty room; recorded in audit. No taxes are posted yet. |
| `check_out(p_reservation_id uuid, p_allow_balance boolean default false)` | FO; `p_allow_balance` owner/manager only | `jsonb {reservation_id, status:'checked_out', balance_minor, housekeeping_task_id}`. Needs `checked_in`. Blocked unless folio balance = 0 (or manager override, audited with the balance). Sets room `dirty`, closes the folio, creates an open `clean` housekeeping task. |

### Folio (owner, manager, front_desk, accountant can read; sign convention: positive balance = guest owes)
| Function | Roles | Returns |
|---|---|---|
| `get_folio(p_reservation_id uuid)` | owner, manager, front_desk, accountant (RLS) | `jsonb {folio:{id,reservation_id,status,currency}, balance_minor, charges_minor, payments_minor, refunds_minor, adjustments_minor, entries:[{id,entry_type,category,amount_minor,description,method,reference,reason,posted_by,created_at}]}`, entries in posting order. Other roles/tenants: `folio not found`. |
| `post_charge(p_folio_id uuid, p_amount_minor bigint, p_description text, p_category text default 'other', p_idempotency_key text default null)` | owner, manager, front_desk, accountant | `uuid` entry id. Amount 1..100000000. Category room, food_beverage, minibar, parking, spa, fee, tax, other. Refused on a closed folio. |
| `record_payment(p_folio_id uuid, p_amount_minor bigint, p_method text, p_reference text default null, p_idempotency_key text default null)` | owner, manager, front_desk, accountant | `uuid`. Method cash, card_external, bank_transfer, other. Amount must not exceed the balance. Allowed on a closed folio (late settlement). The reference is an external terminal/transfer reference only; card-like text is rejected by `private.looks_like_card_number` (see Phase 10 review fixes). |
| `record_refund(p_folio_id uuid, p_amount_minor bigint, p_method text, p_reason text, p_reference text default null, p_idempotency_key text default null)` | owner, manager, accountant | `uuid`. Cannot exceed net amount paid. |
| `adjust_folio(p_folio_id uuid, p_amount_minor bigint, p_reason text, p_idempotency_key text default null)` | owner, manager, accountant | `uuid`. Signed, non-zero: positive raises the balance, negative is a credit. Reason 3-200 chars. Allowed on closed folios. |

Idempotency: a repeated key with the same folio, type and amount returns the original entry id and posts nothing; a different posting under the same key raises `idempotency key was already used for a different posting`. Corrections are new entries (adjustment/refund); nothing is edited or deleted.

### Rooms and housekeeping
| Function | Roles | Returns |
|---|---|---|
| `update_room_status(p_room_id uuid, p_status text, p_reason text default null)` | owner, manager, front_desk: any of available, dirty, clean, inspected, out_of_order, out_of_service. housekeeping: only dirty->clean and clean->inspected | `text` new status. `occupied` is never settable by hand and occupied rooms cannot be changed (`room is occupied; use check-out`). out_of_order/out_of_service need a 3-200 char reason. Setting clean/inspected closes matching open tasks. Same status = no-op. |
| `create_housekeeping_task(p_room_id uuid, p_task_type text, p_notes text default null, p_assigned_to uuid default null)` | owner, manager, front_desk, housekeeping | `uuid`. Types clean, inspect, turndown. One unfinished task per room and type. `p_assigned_to` must be an owner/manager/front_desk/housekeeping member. Keep notes free of guest identity. |
| `start_housekeeping_task(p_task_id uuid)` | same | `void`. open -> in_progress, assigns the caller if unassigned. |
| `complete_housekeeping_task(p_task_id uuid)` | same | `void`. Task -> done. `clean` sets a dirty room to clean; `inspect` sets a dirty/clean room to inspected; `turndown` changes no status. |

### Dashboard and AI usage
| Function | Roles | Returns |
|---|---|---|
| `get_dashboard(p_property_id uuid, p_business_date date default null)` | any member | Same JSON as before. Now backed by a definer implementation so housekeeping/viewer still get it without reading reservations (it contains revenue figures). `property not found` for non-members. |
| `ai_spend_today(p_kind text, p_org uuid default null)` | any user (RLS-scoped) | `bigint` USD micros since 00:00 UTC. `p_kind` hotel (needs `p_org`; members of that org) or dev (super_admin only; others get 0). |

### Error messages (exact)
`authentication required` - `property not found` - `reservation not found` - `room not found` - `room type not found` - `guest not found` - `folio not found` - `task not found` - `insufficient privileges` - `check-out must be after check-in` - `stays are limited to 60 nights` - `check-in date is in the past` - `check-in date is too far in the future` - `invalid number of guests` - `invalid reservation source` - `provide either guest details or a guest id` - `guest first and last name are required (1-80 characters)` - `invalid guest email` - `invalid guest phone` - `invalid guest details` - `party exceeds room type capacity` - `no availability for the selected room type and dates` - `room is not available for the selected dates` - `room is out of service` - `room is occupied` - `room is not clean` - `room does not belong to the selected room type` / `...to the reserved room type` - `a reason of 3-200 characters is required` - `text fields must not contain card numbers` - `reservation cannot be cancelled in its current status` - `reservation cannot be changed in its current status` - `reservation cannot be marked as no-show in its current status` - `arrival date has not been reached` - `only confirmed reservations can be checked in` - `check-in is only allowed on the arrival date` - `the stay has already ended` - `a room must be assigned before check-in` - `only checked-in reservations can be checked out` - `folio balance must be zero before check-out` - `folio is closed` - `amount must be between 1 and 100000000 minor units` - `invalid charge category` - `invalid payment method` - `payment exceeds the folio balance` - `refund exceeds the amount paid` - `description must be 1-200 characters` - `reference is too long` - `invalid idempotency key` - `idempotency key is reserved for approved agent proposals` - `idempotency key was already used for a different posting` - `invalid room status` - `room is occupied; use check-out` - `invalid reason` - `invalid task type` - `invalid notes` - `assignee is not eligible` - `an open task of this type already exists for the room` - `task cannot be started in its current status` - `task is already completed` - `invalid agent kind` - `organization is required for hotel agents`.

### AI usage recording
Reserve-then-settle (migration `20261219000001`, ADR-016). The Netlify Functions sign each payload with HMAC-SHA256 using `AI_USAGE_SIGNING_SECRET`; the database checks it against the Vault secret `ai_usage_signing_secret`.

`public.reserve_ai_usage(p_payload text, p_signature text) returns uuid` runs **before** every Claude call. Under an advisory lock per agent kind it accepts the payload only when:
- the signature matches and the operation is `reserve`;
- `user_id` equals `auth.uid()`;
- it was issued less than 5 minutes ago and the nonce is unused;
- the worst-case cost is within the per-call bound (hotel 0.50 USD, dev 5 USD);
- the caller is a member of the organization (super_admin for dev);
- the caller has fewer than 60 rows of that kind in the last 10 minutes;
- spend today (open reservations included) plus the worst case stays within the signed caps: the organization cap and the platform-wide hotel cap, or the dev cap.

It inserts an open row (`settled = false`) holding the worst case.

`public.settle_ai_usage(p_payload text, p_signature text) returns uuid` runs after the call. It replaces the worst case with the real tokens and cost. It works once, and only on the caller's own open reservation (per-call bounds: hotel at most 200k input / 4096 output tokens, dev 1M / 32k). A reservation that is never settled keeps its worst case.

Errors: `usage signing is not configured`, `invalid usage signature`, `usage record belongs to another user`, `usage record expired`, `usage record already used`, `invalid usage record`, `usage rate limit reached` (P0001), `daily AI budget reached` (53400), `reservation not found or already settled`.

The unsigned `record_ai_usage`, `record_dev_ai_usage` and `hotel_platform_budget_allows` were dropped. Tests: `15_signed_ai_usage.sql`.

## Operations expansion (Phase 10, migration `20261220000001_operations_expansion.sql`)
Free, in-app features only (owner decision 2026-12-14). Same pattern as Phase 4: `public.*` `security invoker` wrapper over `private.*_impl` `security definer` with `search_path = ''`, clients hold SELECT only on the four new tables, every write is an RPC that writes an `audit_logs` row, `anon` has no EXECUTE. Named parameters as in `supabase.rpc(name, { p_... })`. Error classes as in the RPC contract above (`28000`, `P0002` non-member or unknown id, `42501`, `22023`, `P0001`). Roles below: **FO** = owner, manager, front_desk; **ALL** = every member (owner, manager, front_desk, housekeeping, accountant, viewer). No new table or RPC returns guest personal data.

### Role matrix
| RPC | owner | manager | front_desk | housekeeping | accountant | viewer |
|---|---|---|---|---|---|---|
| `create_work_order` | yes | yes | yes | yes (cannot pass `p_take_room_out_of_order`) | - | - |
| `assign_work_order` | yes | yes | - | - | - | - |
| `update_work_order_status` | any order | any order | own (reported or assigned) | own (reported or assigned) | - | - |
| work orders (SELECT) | yes | yes | yes | yes | yes | yes |
| `create_inventory_item`, `update_inventory_item` | yes | yes | - | - | - | - |
| `record_inventory_movement` | any reason | any reason | - | `usage` only | - | - |
| `list_inventory` | yes | yes | yes | yes | yes | yes |
| `create_shift`, `cancel_shift` | yes | yes | - | - | - | - |
| `list_shifts` (RLS) | all shifts | all shifts | own | own | own | own |
| `get_staffing_summary` | yes | yes | yes | yes | yes | yes |
| `get_occupancy_forecast` | yes | yes | yes | - | yes | yes |
| `get_analytics_report` | yes | yes | - | - | yes | yes |

"-" = `42501 insufficient privileges` for members (RPCs) or no rows (RLS). Non-members always get the `not found` message of the RPC.

### Maintenance work orders
| Function | Returns | Behaviour |
|---|---|---|
| `create_work_order(p_property_id uuid, p_room_id uuid, p_title text, p_description text, p_category text, p_priority text, p_take_room_out_of_order boolean default false)` | `uuid` work order id (status `open`, `reported_by` = caller) | `p_room_id` may be null (must belong to the property). Title 1-120, description null or <= 2000, category and priority from the lists above. With `p_take_room_out_of_order = true` (not housekeeping) a room is required, an `occupied` room is refused (`room is occupied; cannot take it out of order`, P0001), otherwise the room becomes `out_of_order` and a `room.status_changed` audit row (with `work_order_id`) is written; a room that is already out of order or out of service is left alone. |
| `assign_work_order(p_id uuid, p_assignee uuid)` | `void` | Null assignee clears the assignment. Assignee must be an owner, manager, front_desk or housekeeping member (`assignee is not eligible`). Closed orders: `work order is closed`. |
| `update_work_order_status(p_id uuid, p_status text, p_note text default null)` | `jsonb {id, status, previous_status, room_id, room_status, other_open_work_orders_for_room, hint}` | Allowed: open -> in_progress / on_hold / cancelled; in_progress -> on_hold / resolved; on_hold -> in_progress / cancelled. `resolved` and `cancelled` are terminal, `open` is never a target, a repeated status is illegal (`illegal work order status transition`, P0001; also enforced by trigger `work_orders_guard_transition`). `p_status` outside the five values: `invalid work order status`. The note (<= 1000, no card number) is stored in `resolution_note` for resolved/cancelled and kept in the audit row for every step. **The room is never put back in service automatically**: when a resolved or cancelled order has a room that is still `out_of_order`/`out_of_service`, `hint` says so (`Room 103 is still out of order. Return it to service with update_room_status when it is ready.`), otherwise `hint` is null. |

Reads: `select * from maintenance_work_orders` (RLS: every member of the organization). Messages: `property not found`, `work order not found`, `room not found`, `title must be 1-120 characters`, `description must be at most 2000 characters`, `text fields must not contain card numbers`, `invalid work order category`, `invalid work order priority`, `a room is required to take it out of order`, `work order is closed`, `invalid note`. Audit actions: `work_order.created`, `work_order.assigned`, `work_order.status_changed`, `room.status_changed`.

### Inventory
| Function | Returns | Behaviour |
|---|---|---|
| `create_inventory_item(p_property_id uuid, p_sku text, p_name text, p_unit text default 'each', p_category text default 'general', p_reorder_level int default 0, p_par_level int default 0)` | `uuid` item id | SKU is trimmed and upper-cased, 1-40 of letters, digits, `.`, `_`, `-`. Duplicate in the property: `sku already exists for this property`. Levels 0-1000000, par >= reorder (`levels must be whole numbers from 0 to 1000000 and par at least the reorder level`). |
| `update_inventory_item(p_item_id uuid, p_name text default null, p_unit text default null, p_category text default null, p_reorder_level int default null, p_par_level int default null, p_active boolean default null)` | `void` | Null = keep. The SKU never changes. Not requested in the brief; added so items can be deactivated and levels corrected. |
| `record_inventory_movement(p_item_id uuid, p_delta int, p_reason text, p_note text default null, p_unit_cost_minor bigint default null, p_idempotency_key text default null)` | `jsonb {movement_id, item_id, on_hand, below_reorder, replayed}` | Reasons receipt (delta > 0), usage and waste (delta < 0), adjustment and count (signed, `count` = correction to the counted quantity). `abs(delta) <= 1000000`, non-zero. Housekeeping: usage only and no unit cost. Stock may not fall below zero (`insufficient stock`, P0001) **except** `count` and `adjustment` entered by owner/manager; the on-hand figure can then be negative until corrected. Inactive items: `inventory item is inactive`. Idempotency key unique per organization: same key + same item, quantity and reason returns the original movement with `replayed = true` and posts nothing, anything else raises `idempotency key was already used for a different posting`. Unit cost 0-100000000 minor units (property currency). |
| `list_inventory(p_property_id uuid)` | rows `(item_id uuid, sku text, name text, unit text, category text, reorder_level int, par_level int, active boolean, on_hand int, below_reorder boolean, to_par int, last_movement_at timestamptz)` ordered by category, name, sku | `on_hand = sum(delta)`, `below_reorder = active and on_hand <= reorder_level` (at or below), `to_par = greatest(par_level - on_hand, 0)`. No cost data, so housekeeping may call it. |

Reads: `inventory_items` (RLS: every member). `inventory_movements` carries unit costs: owner, manager, front_desk, accountant, viewer only (housekeeping reads stock through `list_inventory`). Messages: `inventory item not found`, `invalid inventory reason`, `quantity must be a non-zero whole number up to 1000000`, `quantity sign does not match the reason`, `unit cost must be between 0 and 100000000 minor units`, `invalid note`, `invalid idempotency key`, `insufficient stock`, `name must be 1-120 characters`, `unit must be 1-20 characters`, `category must be 1-40 characters`, `sku must be 1-40 letters, digits, dot, dash or underscore`. Audit actions: `inventory.item_created`, `inventory.item_updated`, `inventory.movement_recorded`.

### Staff shifts
Overlap rule (design choice): the exclusion constraint compares **wall-clock ranges in the property timezone** (`shift_date + starts_at` to `shift_date + ends_at`, plus one day when `ends_at <= starts_at`). A `tstzrange` would need a timezone lookup, which is not immutable and cannot be indexed. Consequences: ranges are half-open (back-to-back shifts are fine), daylight-saving changeovers are ignored (a 23 or 25 hour night), and the same member can be scheduled at the same time on two different properties.

| Function | Returns | Behaviour |
|---|---|---|
| `create_shift(p_property_id uuid, p_user_id uuid, p_department text, p_shift_date date, p_starts_at time, p_ends_at time, p_note text default null)` | `uuid` shift id | `p_user_id` must be a member of the organization (`staff member is not a member of this organization`). `p_shift_date` between today - 30 and today + 365 in the property timezone. Zero length and more than 16 hours are refused. Overlap: `shift overlaps an existing shift of this staff member` (P0001). |
| `cancel_shift(p_shift_id uuid)` | `void` | Sets `status = 'cancelled'` (row kept, slot freed). Twice: `shift is already cancelled`. |
| `list_shifts(p_property_id uuid, p_from date, p_to date)` | rows `(shift_id uuid, user_id uuid, department text, shift_date date, starts_at time, ends_at time, overnight boolean, status text, note text)` ordered by date, start, user | `security invoker`: RLS returns every shift to owner/manager and only the caller's own shifts to everyone else. Cancelled shifts are included (`status`). Filters by `shift_date`; range at most 366 days (`invalid date range`, `date range is limited to 366 days`). |
| `get_staffing_summary(p_property_id uuid, p_date date default null)` | `jsonb {property_id, date, departments:{front_desk|housekeeping|maintenance|management|food_beverage|other:{staff, shifts, scheduled_minutes}}, total_staff, housekeeping:{scheduled_staff, open_clean_tasks, in_progress_clean_tasks, dirty_rooms, departures_expected, departures_remaining, stayovers, tasks_per_scheduled_housekeeper}}` | Null date = today in the property timezone. Counts scheduled shifts by `shift_date` (an overnight shift counts on its start day), `staff` = distinct members. Every department is always present. `departures_expected` = reservations with `check_out = date` and status pending/confirmed/checked_in/checked_out, `departures_remaining` = the same without checked_out, `stayovers` = checked_in with `check_in < date < check_out`. `tasks_per_scheduled_housekeeper` = (open + in-progress clean tasks) / scheduled housekeeping staff, one decimal, null when nobody is scheduled. Aggregates only: no names, no guest data. |

Messages: `invalid department`, `shift date and times are required`, `shift date is out of range`, `a shift must not be zero length`, `a shift must not be longer than 16 hours`, `shift not found`. Audit actions: `shift.created`, `shift.cancelled`.

### Forecast and analytics (read-only, deterministic, no machine learning)
`get_occupancy_forecast(p_property_id uuid, p_from date, p_days int default 30)` returns one row per day, `p_days` 1-90 (`days must be between 1 and 90`), columns:
`(stay_date date, sellable_rooms int, otb_room_nights int, otb_occupancy_pct numeric, arrivals int, departures int, pickup_avg_additional numeric, history_samples int, no_history boolean, pickup_estimate_room_nights int, pickup_estimate_occupancy_pct numeric, otb_revenue_minor bigint, projected_revenue_minor bigint)`.

Formulas (night D means `check_in <= D < check_out`):
- `sellable_rooms` = rooms not `out_of_order`/`out_of_service` right now (as `get_dashboard`), the same for every day.
- `otb_room_nights` (on the books) = reservations with status pending, confirmed, checked_in or checked_out that cover night D. Cancelled and no-show are excluded. `otb_occupancy_pct = round(otb * 100 / sellable, 1)`, 0.0 when nothing is sellable (can exceed 100 if rooms were taken out of service after booking).
- `arrivals` / `departures` = those reservations with `check_in = D` / `check_out = D` (departures include not yet arrived stays, unlike the dashboard, which counts today's checked-in stays).
- `otb_revenue_minor` = sum of `total_minor / (check_out - check_in)` over the OTB reservations, integer division, exactly the per-night figure of `get_dashboard`.
- **Pickup estimate**, with T = today in the property timezone, L = D - T days (stay dates from T on): comparison dates D(k) = D - 7k for k = 1..8 that are already past (D(k) < T) and not before the property's first booking date (earliest `created_at`, property timezone). N(k) = number of OTB-status reservations covering night D(k) whose booking date (`created_at` in the property timezone) lies in (D(k) - L, D(k)], that is, bookings made inside the last L days before that night. `pickup_avg_additional` = mean of N(k) (one decimal), `history_samples` = number of comparison dates. `pickup_estimate_room_nights = min(max(sellable, otb), otb + round(pickup_avg_additional))`. `pickup_estimate_occupancy_pct` likewise.
- **No history**: when no comparison date qualifies, the estimate equals OTB and `no_history = true`. Past stay dates (before T) are actuals: estimate = OTB, `history_samples = 0`, `no_history = false`. For L = 0 the booking window is empty, so today's estimate equals OTB.
- `projected_revenue_minor = otb_revenue_minor + (estimate - otb) * ADR`, ADR = `otb_revenue / otb` (integer division) or, with no OTB nights, the mean room type `base_rate_minor`.
- Limitation: cancellations carry no timestamp, so N(k) counts only reservations that were not cancelled later (a net pickup). Seeded demo reservations all share one `created_at`, so the demo property reports `no_history = true`.

`get_analytics_report(p_property_id uuid, p_from date, p_to date)` returns `jsonb`, range at most 366 days inclusive (`invalid date range`, `date range is limited to 366 days`):
```
{ property:{id,name,timezone,currency}, from, to, days, sellable_rooms,
  totals:{ available_room_nights, room_nights_sold, occupancy_pct, room_revenue_minor, adr_minor, revpar_minor,
           bookings, cancellations, cancellation_rate_pct, no_shows, average_length_of_stay },
  by_day:[{date, room_nights_sold, sellable_rooms, occupancy_pct, room_revenue_minor, adr_minor, revpar_minor}],
  by_room_type:[{room_type_id, code, name, sellable_rooms, room_nights_sold, occupancy_pct, room_revenue_minor, adr_minor, revpar_minor}],
  by_source:[{source, bookings, cancellations, room_nights_sold, room_revenue_minor, adr_minor, revenue_share_pct}] }
```
Definitions (same as `get_dashboard`): `sellable_rooms` = rooms not out_of_order/out_of_service now, applied to every day, `available_room_nights = sellable * days`. `room_nights_sold` = realised stay nights: reservations with status `checked_in` or `checked_out` covering the night; a checked-out stay ends on the date of its `checked_out` history entry when that is earlier than the booked `check_out` (early departure), so for the business date `sold = in_house`. Nights after today therefore report zero (use the forecast for the future). Per-night revenue = `total_minor / booked nights`, integer division (remainder cents are not allocated). `occupancy_pct = round(sold * 100 / available, 1)`, `adr_minor = revenue / sold`, `revpar_minor = revenue / available` (integer division, 0 when the divisor is 0). `by_room_type` uses the rooms of that type for `sellable_rooms` and `sellable * days` as the divisor, ordered by code. `by_source` uses `reservations.source` (direct, phone, walk_in, booking_site, corporate, other), ordered by revenue then source; `revenue_share_pct` is the share of the total. **By arrival date** (`check_in` inside the range, all statuses): `bookings`, `cancellations`, `no_shows`, `cancellation_rate_pct = round(cancelled * 100 / bookings, 1)`, and `average_length_of_stay` (mean booked nights of checked_in/checked_out arrivals, two decimals, 0.0 when none). Tests: `supabase/tests/41_operations_expansion.sql` (the by-source section exists because `reservations.source` exists).

## Member directory (migration `20261221000001_member_directory.sql`)
`public.list_organization_members(p_organization_id uuid)` returns `(user_id, display_name, role)` for the members of that organization. It is a security invoker wrapper over `private.list_organization_members_impl` (definer, `search_path = ''`, `private.require_auth` and `private.authorize`). A caller who is not a member gets `organization not found`; anon has no EXECUTE. It returns no email, no platform role and nothing else from `profiles` or `auth.users`; a display name equal to the email local part (sign-up fallback) is returned as null. The `profiles` SELECT policy is unchanged (own row only). Test: `supabase/tests/46_member_directory.sql`.

## Agent tables (Phases 5–6)

| Migration | Tables | Access |
|---|---|---|
| `20261217000001_hotel_agents.sql` | `hotel_agent_conversations`, `hotel_agent_messages`, `hotel_agent_proposals` | RLS on all three. Clients have **SELECT only**: conversations and messages to their creator, or to owners and managers of the organization; proposals to members who created them, owners and managers, or members whose role may approve that tool. Writes go only through `security invoker` wrappers over `private.*_impl` definer functions (`search_path=''`): `create_hotel_agent_conversation`, `add_hotel_agent_message`, `record_hotel_agent_tool_call` (audit), `create_hotel_proposal` (the server computes the args hash), `approve_hotel_proposal` (checks role, status, expiry and hash, then consumes atomically: single use), `reject_hotel_proposal`, `expire_hotel_proposal`, `mark_hotel_proposal_result`. Tool roles and approver roles are fixed in SQL (`private.hotel_tool_roles`, `private.hotel_tool_approvers`), so a changed JSON file cannot widen them. Tests: `supabase/tests/31_hotel_agents.sql`. Phase 10 review fixes (migration `20261220000003_phase10_review_fixes.sql`, tests `43_phase10_review_fixes.sql`): `approve_hotel_proposal` is argument-aware (`private.hotel_tool_approvers_for(tool, args)`, `private.hotel_proposal_row_ok`, `private.can_approve_hotel_proposal`; housekeeping cannot approve `out_of_order`/`out_of_service`/`available` room changes or non-`usage` stock movements, front_desk and housekeeping only their own work orders); the idempotency key prefix `hotel-proposal:` is reserved (`private.assert_hotel_proposal_key`, called by `post_entry` and `record_inventory_movement`; message `idempotency key is reserved for approved agent proposals`, 22023); `create_hotel_proposal` refuses card-like text in the arguments and summary; `private.looks_like_card_number` now detects 13 to 19 digits with separators (16+ always, 13 to 15 with Luhn, UUIDs and ISO date-times ignored) and cvv/cvc/security code patterns. |
| `20261220000004_phase10_rereview_fixes.sql` | (functions only) | Vera re-review: `private.jsonb_has_card_text` and the lower-case UUID rule in `create_hotel_proposal`, reject allowed for creator, owner/manager or whoever could approve, no client EXECUTE on `can_approve_hotel_proposal` / `hotel_tool_approvers_for`, reserved proposal key checks description, reference and unit cost. Tests: `supabase/tests/44_phase10_rereview_fixes.sql`. |
| `20261220000005_phase10_final_fixes.sql` | (functions only) | Vera second re-review: card numbers written as JSON numbers are refused (`create_hotel_proposal` checks the document text, the walk, which now includes numbers, and the summary); upper-case UUIDs are refused anywhere in the arguments (nested, array, braces, urn, free text); under the reserved `hotel-proposal:` key every field the call passes must equal the stored argument after trim (empty counts as none; absent argument means the call value must be empty): charge description, payment reference, stock note. Known limit: an array of separate short strings is not detected. Tests: `supabase/tests/45_phase10_final_fixes.sql`. |
| `20261216000001_dev_agent_console.sql` | `dev_agent_conversations`, `dev_agent_messages`, `dev_change_proposals` | super_admin only (checked in `profiles`); no client INSERT/UPDATE; hash-bound, single-use, expiring approval. Details: [AGENT_CONSOLE.md](AGENT_CONSOLE.md). Tests: `supabase/tests/21_dev_console.sql`. |

AI spend is written only through `public.reserve_ai_usage` and `public.settle_ai_usage` (server-signed, ADR-016) and read with `ai_spend_today`.

## Manual super admin promotion
`supabase/manual/promote-super-admin.sql` (see `supabase/manual/README.md`). `supabase/seed.sql` creates no data.

## Migrate and test
```bash
export DO_NOT_TRACK=1
npx supabase db reset            # applies all migrations to the local stack
bash supabase/tests/run.sh       # psql, one rolled-back transaction per file; optional arg filters files
```
Files: `01_identity` (profiles, role guard, anon lockout, structural checks), `02_isolation` (two tenants, roles, forged ids), `03_reservations` (double booking, constraints, transitions; fixtures are inserted by a privileged helper because clients can no longer insert), `04_dashboard` (hand-computed fixture), `05_create_organization`, `06_promote_super_admin`, `07_security_review_fixes`, `08_pii_restriction` (ADR-014, no client writes), `09_reservation_rpcs` (pricing, availability, validation, workflow, roles, cross-tenant), `10_folio` (ledger, idempotency, card-number rejection, append-only, roles, cross-tenant), `11_housekeeping`, `12_ai_usage` (plus structural checks: anon execute, search_path, RLS), `13_demo_operations`, `41_operations_expansion` (work orders, inventory, shifts, forecast, analytics, structure checks). Shared fixture for 08+: `_fixture_ops.sql`. Override the target with `DATABASE_URL`.

## Limitations and open points
- Phase 10: no demo seed for work orders, inventory or shifts (the new tables start empty). `staff_shifts` overlap is checked on property wall-clock time (see Staff shifts), not across properties. Inventory has no purchase orders, suppliers or valuation. Work orders have no attachments or comments; the status note is stored once (resolved/cancelled) and in the audit row. Co-workers' names come from the member directory (`list_organization_members`, below), shown as "Name · Role".
- No payment data of any kind is stored beyond method and an external reference. No taxes are modelled yet (room charges only; `tax` is an allowed charge category). Pricing is nights x `base_rate_minor`; rate plans, seasons and length-of-stay rules are not implemented.
- Reservations cannot be edited after creation (dates, guest, occupancy): there is no `modify_reservation` RPC yet, and room moves/upgrades for in-house guests are not implemented. Early departure does not refund unused nights automatically; a manager uses `adjust_folio`.
- Availability counts rooms by their *current* status (no maintenance calendar). Creating a guest through `create_reservation` always inserts a new guest row (no email de-duplication).
- **Resolved (ADR-016, which supersedes ADR-015):** AI usage needs a server signature, so members can no longer add fake spend (Vera M2). Development-agent usage is recorded once, as `ai_usage` rows of kind `dev`.
- `public.room_stays` is a non-invoker view by design (see RLS matrix).
- `organization_members` can still be inserted directly by owner/manager (RLS-limited, audited). An invitation/accept flow is required before any member-management UI ships.
- Room attributes other than status (number, floor, type) cannot be edited by clients; room types cannot change `code`. Deleting an organization/property is impossible once ledgers or audit rows exist (append-only triggers); no delete feature is offered.
- Profiles stay readable only by their owner; co-workers' display names and roles come from `list_organization_members` (same organization only). A former email local part used as the sign-up fallback name stays visible to co-members after an email change until the user sets a name (accepted, low; SECURITY.md).
- Concurrency of the exclusion constraint, the per-room-type advisory lock and the 3-org cap is enforced by Postgres but not load-tested.
- Not verified: behaviour through PostgREST/GoTrue over HTTP (tests use psql with simulated JWT claims); that belongs to the Playwright e2e tests.
