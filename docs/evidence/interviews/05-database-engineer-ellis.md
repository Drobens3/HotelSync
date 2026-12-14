# Interview 05: Database Engineer (Ellis)

- **Interviewee:** Ellis (`database-engineer`), Team A development agent
- **Question (verbatim):** "@agent-database-engineer Explain the proposed hotel database architecture and how we will prevent double bookings, maintain guest folios, and isolate data between different hotels."
- **Date:** 2026-12-14
- **Context:** Conducted in the Claude Code build session at the owner's request

---

## Answer

I separate what is built and tested (Phase 3) from what is planned (Phase 4). Sources: `docs/DATABASE.md`, `supabase/migrations/2026121400000{1..6}_*.sql`, `docs/DECISIONS.md` (ADR-014), and my knowledge examples 01 to 03.

### Architecture
PostgreSQL 17 on Supabase. Keys are UUIDs, timestamps are UTC `timestamptz`, stay dates are plain `date` in the property's timezone, and money is `bigint` minor units plus a currency code (never floats).

The hierarchy is organization (a hotel company), then properties, then room types, rooms, guests and reservations. Memberships link users to organizations with a role: owner, manager, front_desk, housekeeping, accountant or viewer. Audit logs are append-only.

Every child table has a composite foreign key `(property_id, organization_id)` to `properties`. Room, guest and room-type references are also composite on `(id, property_id)`. A forged organization id or a cross-property reference is rejected by the database itself, not only by application code.

### Preventing double bookings
`reservations` has a GiST exclusion constraint, `reservations_no_room_overlap`. It uses `room_id with =` and `daterange(check_in, check_out, '[)') with &&`. It applies only to pending, confirmed and checked_in reservations that have a room.

- Two active stays for one room cannot overlap, even under concurrent writes. The database decides, not a check-then-insert in application code.
- The half-open range lets one guest leave and another arrive on the same day.
- Cancelled and no-show stays free the room.
- A status trigger allows only the legal transitions (for example pending to confirmed, confirmed to checked_in).

`03_reservations` tests this, and example 01 passed on PostgreSQL 16. Not verified: behaviour under heavy concurrent load. The constraint is Postgres-enforced, but I have not load-tested it.

### Guest folios (Phase 4, not built yet)
No folio tables exist today. No payment data of any kind is stored. The design follows my executed example 03:

- **Append-only ledger.** Charges, taxes, payments and adjustments are signed integer rows. Clients get no UPDATE or DELETE, and a trigger blocks both. A mistake is fixed with a reversing entry.
- **Idempotency.** There is a unique key per folio, plus a per-property key in the real schema. A retried payment is rejected as a duplicate, so it cannot post twice.
- **Server-side balance.** The balance is the SQL sum of the signed rows. The browser and the AI never compute it. The example gives 18900 + 2268 - 10000 - 500 = 10668 cents.
- **Tax.** Integer basis points with half-up rounding per line.
- **Card data.** Never raw card numbers or CVV. Only a provider reference, the last four digits and the brand.
- **Approval.** Refunds and adjustments above a threshold need human approval and are audited.
- **Totals.** `reservations.total_minor` is client-supplied today. Phase 4 moves it to server-side computation through an audited function.

### Isolating hotels
Row Level Security is enabled on every tenant table. Policies are `to authenticated`, and `anon` has no privilege on any table or function. Policies call membership helpers in a non-exposed `private` schema, wrapped as `(select ...)` for performance.

- Authorization uses `organization_members`, never `user_metadata`.
- Clients get column-level UPDATE grants only, and nobody can DELETE.
- Writes that need privilege go through validated `security definer` functions with a fixed `search_path`. Agents never get arbitrary SQL.
- Non-members see zero rows. `02_isolation` tests two tenants with forged ids, and example 02 passed.
- The super admin is a platform role. It does not implicitly read hotel guest data.

Not verified: behaviour over HTTP through PostgREST and GoTrue. My tests use psql with simulated JWT claims, so the e2e tests have to cover that.

### ADR-014: housekeeping and viewer must not see guest PII
Accepted today. I checked the current policies, and **this is not enforced yet**. `guests_select` and `reservations_select` allow any organization member, including housekeeping and viewer. That is a Phase 3 gap, and it matches the ADR's note that implementation is Phase 4.

My plan:
1. Add `private.can_read_guest_pii(org)`. It is true only for owner, manager, front_desk and accountant.
2. Change the `guests` SELECT policy to use it, so the base table returns zero rows to housekeeping and viewer.
3. Revoke direct table SELECT on `reservations.guest_id`. Staff who need stay data (room, dates, status, housekeeping) read a view or column-granted set that omits the guest link. The view runs as the invoker, so RLS still applies. `get_dashboard` is aggregate-only, so it leaks no identity.
4. Check the other places guest identity could leak: notes, audit-log `details`, and the future folio ledger descriptions. Folios will be readable only by roles allowed to see PII.
5. Write failing-then-passing SQL tests for both roles against every table and view. Vera reviews the RLS and Quinn verifies the tests before any commit.

Doing this in the database means a client bug or a copied API call cannot expose the data. The UI hides the fields too, but it is not the control.

### Review
Vera must review the RLS and PII changes. Quinn must verify the tests. Rowan should confirm the view design.
