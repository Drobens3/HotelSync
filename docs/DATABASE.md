# HotelSync database (Phase 3)

Owner: Ellis (database-engineer). Contract: `docs/ARCHITECTURE.md` sections 3-5; ADR-010, ADR-011, ADR-012.
Engine: Supabase local stack, PostgreSQL 17. Migrations: `supabase/migrations/2026121400000N_*.sql`.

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
| `audit_logs` | append-only (update/delete/truncate trigger raises). `organization_id` null for platform events. `actor_id` has no FK so the log survives user deletion. |

Tenant integrity: every child has composite FKs `(property_id, organization_id)` -> `properties(id, organization_id)`; room type, room and guest references are `(id, property_id)` composite FKs. A forged `organization_id` or a cross-property reference is rejected by the database, not only by RLS.

Indexes: every `organization_id`; `(property_id, check_in, check_out)`, `(property_id, status)`, room/guest/room_type FKs, `organization_members(user_id)`, `audit_logs(organization_id, created_at desc)`, GiST index from the exclusion constraint.

## RLS matrix
All policies are `to authenticated`, helpers wrapped in `(select private.…)`. `anon` has no privilege on any table or function. S = select (any member), I = insert, U = update (column list in brackets), - = no access. Nobody has DELETE.

| Table | owner | manager | front_desk | housekeeping | accountant | viewer |
|---|---|---|---|---|---|---|
| profiles (own row only) | S, U[display_name] | same | same | same | same | same |
| organizations | S, U[name] | S, U[name] | S | S | S | S |
| organization_members | S, I, U[role] | S, I/U non-owner roles | S | S | S | S |
| properties | S, I[org,name,tz,currency,lat,lon,address,city,country], U[name,timezone,lat,lon,address,city,country] | same | S | S | S | S |
| room_types | S, I, U[name,base_rate_minor,max_occupancy] | same | S | S | S | S |
| rooms | S, I, U[status] | S, I, U[status] | S, U[status] | S, U[status] | S | S |
| guests | S, I, U[names,email,phone,vip,notes] | same | same | S | S | S |
| reservations | S, I, U[guest,room_type,room,dates,status,adults,children,source] | same | same | S | S | S |
| audit_logs | S | S | S | S | S | S |

Non-members see zero rows of any tenant table. `private.*` is not exposed through the Data API (`api.schemas` = public, graphql_public) and `anon`/PUBLIC hold no EXECUTE on any function in `public` or `private`.

## RPC reference
| Function | Security | Behaviour |
|---|---|---|
| `public.create_organization(p_org_name, p_property_name, p_timezone, p_currency, p_with_demo_data default false) returns uuid` | invoker wrapper -> `private.create_organization_impl` (definer) | Requires `auth.uid()`. Trims and validates names (2-120 chars), timezone (must exist in `pg_timezone_names`), currency (upper-cased, 3 letters). At most 3 organizations per creator (per-user advisory lock). Creates org with unique slug (`<name>-<8 hex>`), owner membership, first property, audit rows. With `p_with_demo_data = true` the given org and property names are kept, but location (Miami Beach, 25.7907 / -80.1300), timezone `America/New_York` and currency `USD` are forced, because seeded rates and dates are USD / New York. |
| `public.get_dashboard(p_property_id uuid, p_business_date date default null) returns jsonb` | invoker (RLS applies) | JSON as in ARCHITECTURE section 5. `null` date = today in the property timezone. Raises `property not found` (SQLSTATE P0002) if the property does not exist or is not visible. |

Formula decisions where the contract left room: `occupancy.occupied` = rooms with status `occupied`; `percent` = `round(occupied*100/sellable, 1)` (0-100 scale, 0.0 if nothing sellable). `arrivals.expected` = `check_in = d` and status pending/confirmed/checked_in/checked_out (cancelled and no_show excluded); `arrivals.checked_in` = same date, status checked_in/checked_out. `departures.expected` = `check_out = d` and status checked_in/checked_out; `departures.checked_out` = status checked_out. `in_house`, revenue, ADR and RevPAR follow ARCHITECTURE section 5 exactly (integer division).

Errors the SPA can show (message text): `authentication required` (28000), `organization name must be 2-120 characters`, `property name must be 2-120 characters`, `invalid timezone` (fixed text, no reflected input), `invalid currency (expected a 3-letter ISO 4217 code)` (all 22023), `You have reached the maximum of 3 organizations per user` (P0001), `property not found` (P0002).

### Demo data (`private.seed_demo_property`, no client EXECUTE)
150 rooms on floors 1-10 (101-115 ... 1001-1015), 5 room types (STQ 129.00, STK 149.00, DLX 189.00, JRS 249.00, STE 349.00 USD), 40 fictional guests (`@example.com`, phones `+1-555-01xx`), 182 reservations relative to the property's current date: in-house, departing today, checked out today, arrivals today (some checked in), same-day turnover, cancelled, no-show, future confirmed, past history, and 12 unassigned. 3 rooms are out of order/service. Room status is consistent with reservations (96 occupied rooms = 96 checked-in reservations not yet past check-out). Deterministic apart from dates and ids.

## Manual super admin promotion
`supabase/manual/promote-super-admin.sql` (see `supabase/manual/README.md`). `supabase/seed.sql` creates no data.

## Migrate and test
```bash
export DO_NOT_TRACK=1
npx supabase db reset            # applies all migrations to the local stack
bash supabase/tests/run.sh       # psql, one rolled-back transaction per file; optional arg filters files
```
Files: `01_identity` (profiles, role guard, anon lockout, structural checks), `02_isolation` (two tenants, roles, forged ids), `03_reservations` (double booking, constraints, transitions), `04_dashboard` (hand-computed fixture), `05_create_organization` (validation, 3-org cap), `06_promote_super_admin` (robust to pre-existing audit rows), `07_security_review_fixes` (migration 6). Override the target with `DATABASE_URL`.

## Limitations and open points
- Folios/ledger, housekeeping tasks, maintenance, reservation history and rate plans are Phase 4. No payment data of any kind is stored.
- Phase 3 reservation inserts still carry a client-supplied `total_minor` (currency is forced to the property's). Price changes after creation must go through an audited RPC in Phase 4, which will also compute totals server-side. `properties.currency` is immutable for clients.
- `organization_members` can still be inserted directly by owner/manager (RLS-limited, now audited). An invitation/accept flow is required before any member-management UI ships (Phase 4+).
- Room attributes other than `status` (number, floor, type) cannot be edited by clients yet; room types cannot change `code`.
- Reservation status transitions are enforced in the database; checks such as "room must be clean before check-in" are Phase 4 workflow functions.
- `audit_logs` rows are only written by definer functions (and the manual script); there is no client-side audit insert. Organizations that have audit rows cannot be deleted (by design; deletion is not offered).
- Profiles are readable only by their owner, so a member list cannot show co-workers' display names yet.
- Concurrency of the exclusion constraint and the 3-org cap is enforced by Postgres (constraint, advisory lock) but not load-tested.
- The "3 organizations" cap counts organizations by `created_by`; deleting a user sets it null.
- Not verified: behaviour through PostgREST/GoTrue over HTTP (tests use psql with simulated JWT claims); that belongs to the Playwright e2e tests.
