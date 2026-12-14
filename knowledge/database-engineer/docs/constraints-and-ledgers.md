# Exclusion constraints and ledgers (PostgreSQL)

**Official source(s):**
- https://www.postgresql.org/docs/16/ddl-constraints.html
- https://www.postgresql.org/docs/16/btree-gist.html

**Date retrieved:** 2026-12-14  
**Prepared for:** Ellis (`database-engineer`)

## Relevant technical information

- Exclusion constraints with GiST prevent overlapping ranges: `exclude using gist (room_id with =, daterange(...) with &&)`; `btree_gist` needed for `=` on scalar columns.
- Partial exclusion with `where (...)` ignores cancelled/no-show stays.

## Implementation guidance for HotelSync

- Half-open `[)` ranges allow same-day turnover.
- Ledgers are insert-only with reversing entries.

## Known limitations

- postgresql.org pages were not re-fetched in this session (host not on the allowlist); facts verified by executing examples 01 and 03 on PostgreSQL 16.15.
