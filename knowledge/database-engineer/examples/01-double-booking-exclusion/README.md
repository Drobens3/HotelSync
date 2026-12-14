# Example: Double-booking prevention

**Agent:** Ellis (`database-engineer`)  
**Purpose:** GiST exclusion constraint rejects overlapping stays; allows back-to-back, other rooms and cancelled stays.

**Files:** `example.sql`, `expected.json`, `run.sh`

## How it was executed

- Command: `su postgres -c "bash run.sh"` — needs a PostgreSQL superuser and an `hs_examples` database (override with `EXAMPLES_DATABASE_URL`) (or `python3 scripts/run_knowledge_examples.py database-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `conflicting key value violates exclusion constraint "no_overlapping_stays"`
- `violates check constraint`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
psql:example.sql:5: NOTICE:  schema "ex_booking" does not exist, skipping
--- A: first booking room 101, Dec 10-12 (expect success)
--- B: overlapping booking room 101, Dec 11-13 (expect ERROR: conflicting key value violates exclusion constraint)
psql:example.sql:28: ERROR:  conflicting key value violates exclusion constraint "no_overlapping_stays"
DETAIL:  Key (room_id, daterange(check_in, check_out, '[)'::text))=(101, [2026-12-11,2026-12-13)) conflicts with existing key (room_id, daterange(check_in, check_out, '[)'::text))=(101, [2026-12-10,2026-12-12)).
--- C: back-to-back booking room 101, Dec 12-14 (expect success)
--- D: same dates, other room 102 (expect success)
--- E: cancelled reservation does not block (cancel A, then rebook Dec 10-12)
--- F: invalid date range (expect ERROR: check constraint)
psql:example.sql:37: ERROR:  new row for relation "reservation_rooms" violates check constraint "reservation_rooms_check"
DETAIL:  Failing row contains (6, 102, 2026-12-20, 2026-12-20, confirmed).
--- Final state
 id | room_id |  check_in  | check_out  |  status   
----+---------+------------+------------+-----------
  1 |     101 | 2026-12-10 | 2026-12-12 | cancelled
  3 |     101 | 2026-12-12 | 2026-12-14 | confirmed
  4 |     102 | 2026-12-11 | 2026-12-13 | pending
  5 |     101 | 2026-12-10 | 2026-12-12 | confirmed
(4 rows)

psql:example.sql:40: NOTICE:  drop cascades to 3 other objects
DETAIL:  drop cascades to extension btree_gist
drop cascades to table rooms
drop cascades to table reservation_rooms
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Plain PostgreSQL 16.15 locally; Supabase runs PostgreSQL with btree_gist available (to verify in Phase 3).
