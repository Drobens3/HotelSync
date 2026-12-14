# Example: Profiles, default role and self-promotion block

**Agent:** Sage (`supabase-auth-engineer`)  
**Purpose:** Profile trigger ignores metadata roles; first user not promoted; user cannot set platform_role; RLS limits reads to own profile.

**Files:** `example.sql`, `expected.json`, `run.sh`

## How it was executed

- Command: `su postgres -c "bash run.sh"` — needs a PostgreSQL superuser and an `hs_examples` database (override with `EXAMPLES_DATABASE_URL`) (or `python3 scripts/run_knowledge_examples.py supabase-auth-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `first@example.test   | First User   | user`
- `permission denied for table profiles`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
psql:../../../_shared/supabase_auth_stub.sql:10: NOTICE:  schema "auth" already exists, skipping
psql:../../../_shared/supabase_auth_stub.sql:11: NOTICE:  relation "users" already exists, skipping
psql:example.sql:4: NOTICE:  table "profiles" does not exist, skipping
psql:example.sql:25: NOTICE:  trigger "on_auth_user_created" for relation "auth.users" does not exist, skipping
--- Sign-up #1 (the first user) and #2, one tries to smuggle platform_role via metadata
--- Expect both rows with platform_role = user (first user is NOT auto-promoted; metadata ignored)
        email         | display_name | platform_role 
----------------------+--------------+---------------
 first@example.test   | First User   | user
 mallory@example.test | Mallory      | user
(2 rows)
--- Mallory updates own display name (expect UPDATE 1)
--- Mallory promotes herself (expect ERROR: permission denied for table profiles)
psql:example.sql:42: ERROR:  permission denied for table profiles
HINT:  Grant the required privileges to the current role with: GRANT UPDATE ON public.profiles TO authenticated;
--- Mallory reads other profiles (expect only her own row)
 display_name | platform_role 
--------------+---------------
 Mallory      | user
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

SIMULATED Supabase auth schema on plain PostgreSQL 16 (knowledge/_shared/supabase_auth_stub.sql); re-verify on a real Supabase project.
