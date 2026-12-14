# Environment Variables and Manual Service Setup

Never paste secret values into Claude chat, issues or commits. The repository has placeholders only (`.env.example`).

## Variables (target architecture)

| Variable | Secret? | Where set | Used by | Purpose |
|---|---|---|---|---|
| `SUPABASE_URL` | No | Netlify env | Functions | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | No (RLS-protected) | Netlify env | Functions | Supabase client with the user's token |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | No — public | Netlify env (build) | Browser bundle | Sign-in, session handling |
| `ANTHROPIC_API_KEY` | **Yes** | Netlify env, "Contains secret values", Functions scope | Functions only | Claude API for both agent systems |
| `GITHUB_TOKEN` | **Yes** | Netlify env, secret | Functions only | Commit approved console proposals |
| `GITHUB_OWNER` / `GITHUB_REPO` / `GITHUB_BRANCH` | No | Netlify env | Functions | Target repository/branch (`Drobens3` / `HotelSync` / `main`) |
| `NETLIFY_SITE_ID` / `NETLIFY_API_TOKEN` | Token is **secret** | Netlify env (optional) | Functions | Verify deploy status after a commit |
| `AI_LIVE_ENABLED` | No | Netlify env | Functions | **Live AI switch, off by default.** Claude is called only when this is exactly `true` (ADR-013) |
| `AI_USAGE_SIGNING_SECRET` | **Yes** | Netlify env, secret, Functions scope; the same value in Supabase Vault via `supabase/manual/set-ai-usage-signing-secret.sql` | Functions + database | Signs AI usage records (ADR-016). If it is missing, AI stays off |
| `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` / `AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS` / `AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | No | Netlify env (optional) | Functions | Daily caps in cents. Defaults: 50 / 25 per hotel / 25 for all hotels together |

Notes from research (`docs/research/netlify.md`):
- Variables declared in `netlify.toml` do **not** reach Functions — set them in the Netlify UI/CLI.
- Secret values are write-only and masked; Netlify's secret scanning fails a build whose output contains them.
- `VITE_`-prefixed variables are embedded in the public bundle — never put secrets there.

## Manual setup steps (owner)

### 1. Supabase (Free plan)
1. Create a project at supabase.com (region near the demo audience). Free projects pause after 1 week of inactivity — resume before demos.
2. Project Settings → API Keys: copy the **Project URL** and **publishable key** into Netlify env vars. Do not use the secret/service-role key for this app.
3. Authentication → URL Configuration: Site URL = your Netlify URL; add Redirect URLs for production and deploy previews.
4. Apply migrations (Phase 3): `supabase link` then `supabase db push` (CLI; see `docs/research/supabase.md` for CLI v3 `--remote` notes).
5. After your first sign-up, run `supabase/manual/promote-super-admin.sql` in the SQL Editor with **your** email (Phase 3).

### 2. Google sign-in
Follow `knowledge/supabase-auth-engineer/examples/03-google-oauth-config/checklist.md`.

### 3. Anthropic
Create an API key in the Claude Console, set a workspace spend limit, and store it only as the Netlify secret `ANTHROPIC_API_KEY`.

### 4. GitHub fine-grained token
GitHub → Settings → Developer settings → Fine-grained tokens → Generate:
- Resource owner: your account; Repository access: **Only select repositories → HotelSync**.
- Permissions: **Contents: Read and write**; Metadata: Read. Do **not** grant Workflows or Administration.
- Expiration: e.g. 90 days. Store as Netlify secret `GITHUB_TOKEN`.

### 5. Netlify
1. Add new site → Import from GitHub → `Drobens3/HotelSync`; production branch `main` (after the owner merges the development branch).
2. Build settings come from `netlify.toml` (Phase 3).
3. Add the variables above; mark secrets.
4. Free plan: 300 credits/month; each production deploy costs 15 credits (≈20 deploys/month). Do not upgrade without deciding to.
