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

## set-ai-usage-signing-secret.sql
Stores the HMAC secret that the database uses to accept AI usage records (migration `20261219000001`). The
**same value** must be set as the Netlify environment variable `AI_USAGE_SIGNING_SECRET`.

1. Generate a random value of at least 32 characters on your computer (`openssl rand -hex 32`).
2. Put it in Netlify (environment variable, Functions scope) and in the script's single `v_secret` line.
3. Run the script in the SQL Editor. Expected: `NOTICE: ai_usage_signing_secret stored`. Clear the editor tab. Don't save the query as a snippet, and delete it from saved snippets or history if the editor kept it (Vera F6). Alternatively, create the secret named `ai_usage_signing_secret` on the dashboard's Vault page.

The value lives encrypted in Supabase Vault. Never commit it and never paste it into a chat. Until both copies
are set, AI chat stays off (it is also off until `AI_LIVE_ENABLED=true`).
