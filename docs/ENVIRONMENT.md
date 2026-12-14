# Environment Variables and Manual Service Setup

Never paste secret values into Claude chat, issues or commits. The repository has placeholders only (`.env.example`). Enter real values in the Netlify and Supabase dashboards. The step-by-step owner procedure is [`docs/DEPLOYMENT.md`](DEPLOYMENT.md); this file is the reference for every variable.

Last audited against the code on 2026-12-14 (Finn). Method: `grep` for `process.env`, `import.meta.env` and `Netlify.env` in `netlify/`, `src/`, `build/`, `vite.config.ts`, `scripts/` and the test folders. Server code reads variables through `readEnv()` in `netlify/lib/aiGate.ts` and `netlify/lib/env.ts` (Netlify runtime first, then `process.env`); the browser reads only `import.meta.env.VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (`src/lib/supabase.ts`). Re-run the grep if those files change.

## A. Set these to deploy (the minimum, AI off, all free)

Set all four in the Netlify UI: **Project configuration > Environment variables**. Do **not** tick "Contains secret values" for these four (see the scanning note below).

| Variable | Secret? | Build-time? | Value | Read by |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | No (public) | **Yes**, baked into the JS bundle; changing it needs a new deploy | `https://<project-ref>.supabase.co` (the build fails for any other shape) | `src/lib/supabase.ts`, `build/supabaseCsp.ts` (pins the CSP `connect-src`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | No (public by design, RLS protects data) | **Yes** | `sb_publishable_...` from Supabase Project Settings > API Keys | `src/lib/supabase.ts` |
| `SUPABASE_URL` | No | No (runtime, Functions) | same URL | `netlify/lib/env.ts` |
| `SUPABASE_PUBLISHABLE_KEY` | No | No (runtime, Functions) | same publishable key | `netlify/lib/env.ts` |

If either `SUPABASE_*` value is missing, every function that needs the database answers `500 config_error` and logs which variable is absent. If `VITE_SUPABASE_URL` is missing at build time, the build warns, injects no CSP pin and the SPA cannot sign in.

Never use the Supabase **secret / service_role** key anywhere: no code path reads one (ADR-011), and `scripts/verify_deploy.mjs` fails if it finds one in the bundle.

## B. Leave unset by default (optional features)

| Variable | Secret? | Default when unset | Purpose / notes |
|---|---|---|---|
| `AI_LIVE_ENABLED` | No | **Unset = AI off** (`isLiveAiEnabled()` is true only for the exact string `true`; `.env.example` ships `false`) | Master switch for every live Claude call (ADR-013). Stays unset for the free deployment |
| `ANTHROPIC_API_KEY` | **Yes** | AI off (`missing_api_key`) | Claude API key, Functions only, never `VITE_`-prefixed. Paid usage, owner's choice |
| `AI_USAGE_SIGNING_SECRET` | **Yes** | AI off (`missing_signing_secret`) | 32+ random characters (`openssl rand -hex 32`). Same value in the Netlify UI and in Supabase Vault (`supabase/manual/set-ai-usage-signing-secret.sql`). Shorter values are treated as unset |
| `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` | No | **50** (US cents/day) | Whole number 0 to 1,000,000; anything else logs `config_error` and uses the default |
| `AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | No | **25** per organization/day | `netlify/lib/hotelAgents/config.ts` |
| `AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | No | **25** for all hotels together/day | `netlify/lib/hotelAgents/config.ts` |
| `GITHUB_TOKEN` | **Yes** | Console commit flow off | Fine-grained token, Contents read/write on this one repository, no Workflows |
| `GITHUB_OWNER`, `GITHUB_REPO` | No | **No default**: with a token but without both, the commit flow stays off | `Drobens3` / `HotelSync` |
| `GITHUB_BRANCH` | No | `main` | Target branch for console commits |
| `NETLIFY_API_TOKEN`, `NETLIFY_SITE_ID` | Token is **secret** | Deploy-status reads off (both are needed) | Optional; lets the console read deploy state |
| `OPEN_METEO_API_KEY` | **Yes** if set | Unset = free endpoint (`api.open-meteo.com`) | **Read by the code** (`netlify/lib/env.ts`, switches to the paid commercial host). Free use needs no key. Leave unset; a key means a paid plan |

Weather (`/api/weather`) is fetched server-side, so the browser CSP needs no Open-Meteo entry, and the app needs no variable for it.

## C. Not for production (do not set in Netlify)

| Variable | Used by | Meaning |
|---|---|---|
| `ANTHROPIC_API_URL`, `GITHUB_API_URL`, `NETLIFY_API_URL` | `netlify/lib/aiGate.ts` `apiBaseUrl()` | Test-server overrides. Honoured **only for loopback hosts**; any other value is ignored with a logged `config_error` |
| `MAILPIT_URL`, `DATABASE_URL`, `DEV_FUNCTIONS_PORT`, `E2E_SKIP_DB_RESET`, `AXE_PATH`, `DEMO_SCREENSHOTS`, `CI` | `netlify/tests/live-*.mts`, `scripts/dev-functions.mjs`, `e2e/`, `playwright.config.ts` | Local test helpers only |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` | `supabase/config.jsonc` (local stack) | Local dummy values. On the hosted project, Google credentials go into the Supabase dashboard, not here and not in Netlify |
| `ENVIRONMENT`, `DATABASE_URL` (`postgresql+psycopg://...`), `REDIS_URL`, `SECRET_KEY`, ... | Legacy `backend/` and `frontend/` (ADR-001) | Reference prototype only; not deployed |

## D. Rules

- **Where.** Netlify variables: Netlify UI only. `netlify.toml` declares none, because variables there do not reach Functions and must never hold secrets. Supabase settings and Vault: Supabase dashboard / SQL editor.
- **Public vs secret.** `VITE_`-prefixed values are embedded in the public bundle: never put a secret behind that prefix. Secrets (`ANTHROPIC_API_KEY`, `AI_USAGE_SIGNING_SECRET`, `GITHUB_TOKEN`, `NETLIFY_API_TOKEN`, `OPEN_METEO_API_KEY`) are ticked "Contains secret values" in Netlify: write-only, masked, and the flag cannot be removed later.
- **Do not mark the four section-A variables secret.** Netlify's secret scanning "scans your repository code and build output files for the existence of secret values" and fails the build when it finds one ([Secrets Controller, retrieved 2026-12-14](https://docs.netlify.com/build/environment-variables/secrets-controller.md)). The Supabase URL and publishable key are deliberately present in the bundle, so flagging them would fail every build (Inference from that page; not tested). If a build ever fails with a secret-scan message naming one of them, delete the variable and re-create it without the flag (the flag cannot be removed in place), or add the key name to `SECRETS_SCAN_OMIT_KEYS`.
- **Scopes.** Per-variable scopes are a Pro feature; on Free every variable is available to builds and Functions ([Environment variables and functions, retrieved 2026-12-14](https://docs.netlify.com/build/functions/environment-variables.md)). If the UI shows a scope picker, choose Builds + Functions (+ Runtime) and never "Post processing" for secrets.
- **Changes need a new deploy.** Values are applied at deploy time; after changing any variable, trigger a deploy (Deploys > Trigger deploy). A production deploy costs 15 credits.
- **Never** paste a secret into chat, an issue, a commit or a saved SQL snippet.

## E. Manual service setup (owner) — details live in `docs/DEPLOYMENT.md`

| Service | What | Where in DEPLOYMENT.md |
|---|---|---|
| Supabase (Free) | Project, `db push`, Auth URLs and password rules, optional Google, super admin | steps 2-4, 6-7, 9 |
| Netlify (Free) | Import from GitHub, section-A variables, deploy | step 5 |
| Google Cloud (free) | OAuth client for "Sign in with Google" (optional) | step 7; details also in `knowledge/supabase-auth-engineer/examples/03-google-oauth-config/checklist.md` |
| Anthropic (paid, optional) | API key and a console spend limit, only if live AI is wanted | step 13 |
| GitHub (free) | Fine-grained token for the Development Agent Console (optional) | step 14 |
