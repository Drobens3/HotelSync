---
name: postgresql-database
description: "Design PostgreSQL/Supabase schemas and migrations for HotelSync with UUIDs, foreign keys, constraints, indexes, UTC timestamps and exclusion constraints against double booking."
---

# Skill: Postgresql Database

**Skill name:** `postgresql-database`
**Used by:** Rowan (`software-architect`), Sage (`supabase-auth-engineer`), Ellis (`database-engineer`)

## Purpose

Keep HotelSync data correct by construction.

## When to use it

- Writing a migration, constraint, index, view or function.
- Optimizing a query.
- Porting the prototype schema.

## Required practices

1. Migrations in `supabase/migrations/<timestamp>_<name>.sql`; never edit an applied migration.
2. `uuid` primary keys (`gen_random_uuid()`), `timestamptz` in UTC, property timezone stored as IANA name.
3. Prevent overlapping stays: `exclude using gist (room_id with =, daterange(check_in, check_out, '[)') with &&) where (status in active states)` (requires `btree_gist`).
4. Check constraints for enums, non-negative amounts, `check_out > check_in`.
5. Money: `bigint` minor units + currency code.
6. Index FKs and RLS filter columns.

## Implementation guidelines

- Expose writes through validated SQL functions or Functions, not ad-hoc client updates.
- Use transactions for multi-step workflows (check-in = reservation status + room status + history).
- Seed data is fictional and flagged `is_demo`.

## Security considerations

- RLS on every exposed table.
- `security definer` functions set `search_path = ''` and live in a non-exposed schema.
- No arbitrary SQL from agents.

## Validation checklist

- [ ] Migration applies on a clean DB.
- [ ] Constraints tested with failing inserts.
- [ ] Indexes on FKs.
- [ ] RLS enabled.

## Relevant examples

- `knowledge/database-engineer/examples/01-double-booking-exclusion/` (executed).
- `knowledge/database-engineer/examples/03-folio-ledger/` (executed).
