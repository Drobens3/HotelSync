# Example: Manual super_admin promotion script

**Agent:** Sage (`supabase-auth-engineer`)  
**Purpose:** Owner-only SQL that promotes exactly one account and fails loudly on typos.

**Files:** `expected.json`, `promote-super-admin.sql`, `run.sh`

## How it was executed

- Command: `su postgres -c "bash run.sh"` — needs a PostgreSQL superuser and an `hs_examples` database (override with `EXAMPLES_DATABASE_URL`) (or `python3 scripts/run_knowledge_examples.py supabase-auth-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `promoted 1 account`
- `first@example.test   | super_admin`
- `expected to promote exactly 1 account, would promote 0`

## Actual output

Recorded automatically at **2026-12-14 11:30 UTC** (exit code 0):

```text
id                  |       email        | platform_role 
--------------------------------------+--------------------+---------------
 00000000-0000-0000-0000-000000000001 | first@example.test | user
(1 row)

psql:promote-super-admin.sql:17: NOTICE:  promoted 1 account
        email         | platform_role 
----------------------+---------------
 first@example.test   | super_admin
 mallory@example.test | user
(2 rows)

--- typo in email (expect ERROR: expected to promote exactly 1 account, would promote 0)
ERROR:  expected to promote exactly 1 account, would promote 0
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Simulated auth schema; the production script will be supabase/manual/promote-super-admin.sql (Phase 3).
