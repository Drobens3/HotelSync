# Example: RLS tenant isolation

**Agent:** Ellis (`database-engineer`)  
**Purpose:** Two fictional hotel organizations: reads/inserts across tenants are blocked; no login sees nothing.

**Files:** `example.sql`, `expected.json`, `run.sh`

## How it was executed

- Command: `su postgres -c "bash run.sh"` — needs a PostgreSQL superuser and an `hs_examples` database (override with `EXAMPLES_DATABASE_URL`) (or `python3 scripts/run_knowledge_examples.py database-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `Ada Example`
- `new row violates row-level security policy for table "guests"`
- `visible_without_login`

## Actual output

Recorded automatically at **2026-12-14 03:13 UTC** (exit code 0):

```text
psql:../../../_shared/supabase_auth_stub.sql:10: NOTICE:  schema "auth" already exists, skipping
psql:../../../_shared/supabase_auth_stub.sql:11: NOTICE:  relation "users" already exists, skipping
psql:example.sql:4: NOTICE:  schema "ex_rls" does not exist, skipping
psql:example.sql:6: NOTICE:  schema "private" already exists, skipping
 simulate_login 
----------------
 
(1 row)

--- Grand manager sees only Grand guests (expect 1 row: Ada Example)
  full_name  
-------------
 Ada Example
(1 row)

--- Grand manager reads Seaside guest by id (expect 0 rows)
 full_name 
-----------
(0 rows)

--- Grand manager inserts into Seaside (expect ERROR: new row violates row-level security policy)
psql:example.sql:61: ERROR:  new row violates row-level security policy for table "guests"
--- No login at all (expect 0 rows)
 visible_without_login 
-----------------------
                     0
(1 row)

psql:example.sql:69: NOTICE:  drop cascades to 3 other objects
DETAIL:  drop cascades to table organizations
drop cascades to table organization_members
drop cascades to table guests
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

SIMULATED auth.uid() (shared stub). Writing this example revealed a stub bug (empty claims setting) that was fixed.
