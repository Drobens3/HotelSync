# supabase/manual

Scripts the project owner runs by hand in the Supabase SQL Editor. They are never executed by the app, by
migrations or by any agent.

## promote-super-admin.sql
Promotes exactly one existing account to `super_admin` (Development Agent Console, Phase 6).

1. Sign up in the app with the account that should become super admin.
2. Open the script, replace `CHANGE-ME@example.com` (single line near the top) with that email.
3. Run it in the SQL Editor. Expected: `NOTICE: promoted 1 account to super_admin` and one row in the final query.

Safety: it fails with a clear error (and changes nothing) for an unknown email, an email matching several
accounts, or when a different super_admin already exists. It writes an `audit_logs` row
(`platform.super_admin_promoted`, no organization). Re-running for the same account is a no-op.

Demoting or replacing a super admin is deliberately not scripted; do it manually and audit it.
Tested by `supabase/tests/06_promote_super_admin.sql`.
