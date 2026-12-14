# HotelSync deployment guide

Owner: Finn (netlify-engineer). Status: **written in Phase 3, extended for Phase 8 preparation on 2026-12-14. No deployment has been done.** No Netlify site, no hosted Supabase project and no Google OAuth client exist yet. Every step marked **[OWNER]** needs the project owner (account access, secrets or approval). Nothing here has been run against Netlify or hosted Supabase; the local tests are listed in section 9.

Sources: https://docs.netlify.com/build/functions/configuration.md, https://docs.netlify.com/manage/routing/redirects/rewrites-proxies.md, `docs/research/netlify.md`, `docs/research/supabase.md`, `docs/ARCHITECTURE.md` sections 1, 2, 6, 8, ADR-011.

## 1. What gets deployed

- Static Vite SPA from `dist/` (`npm run build`).
- Netlify Functions from `netlify/functions/` (`/api/health`, `/api/me`), bundled with esbuild, Node 22.
- Configuration is in `netlify.toml` (build, SPA rewrite, security headers, cache rules).
- No Supabase secret/service-role key is used anywhere (ADR-011).

## 2. Connect GitHub to Netlify (Free plan) [OWNER]

1. Netlify dashboard > **Add new project** > **Import an existing project** > GitHub > authorize and select `Drobens3/HotelSync`.
2. Production branch: `main` (owner decision; merging to `main` needs the owner's authorization).
3. Build settings are read from `netlify.toml`; confirm the UI shows: build command `npm run build`, publish directory `dist`, functions directory `netlify/functions`.
4. Choose the **Free** plan. Do not add paid add-ons without approval.
5. Before the first deploy, add the environment variables in section 3 (otherwise the first build bundles an empty Supabase URL and the SPA cannot sign in).
6. Deploy previews: keep them off by default (ADR-006) to avoid unreviewed builds with live env vars. Per Netlify's credit table, deploy previews, branch deploys and failed deploys are **not metered** (retrieved 2026-12-14), so this is a safety choice, not a credit saving. Only published production deploys cost credits.
7. Keep Netlify secret scanning on (default). It fails builds containing secret values.

## 3. Environment variables (set in the Netlify UI only)

Netlify UI: **Site configuration > Environment variables**. Variables in `netlify.toml` do not reach Functions, and `netlify.toml` holds none.

| Variable | Phase | Used by | Secret? | Notes |
|---|---|---|---|---|
| `SUPABASE_URL` | 3 | Functions | no | `https://<project-ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | 3 | Functions | no (public by design) | `sb_publishable_...`; RLS protects data |
| `VITE_SUPABASE_URL` | 3 | Browser bundle (build time) | no | same URL as above |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 3 | Browser bundle (build time) | no | same publishable key |
| `ANTHROPIC_API_KEY` | later (Phase 5-6) | Functions | **yes** | not needed in Phase 3 |
| `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` | later (Phase 6) | Functions | token is **yes** | not needed in Phase 3 |
| `NETLIFY_SITE_ID`, `NETLIFY_API_TOKEN` | later (Phase 6, optional) | Functions | token is **yes** | deploy status reads |
| `AI_LIVE_ENABLED` | 5-6 | Functions | no | **Default off.** Live Claude calls happen only if this is exactly `true`. Leave unset or `false` until the owner decides |
| `AI_USAGE_SIGNING_SECRET` | 5-6 | Functions | **yes** | 32+ random characters for signed usage records. Set in the Netlify UI (mark as secret, Functions scope) **and** store the same value in Supabase Vault via `supabase/manual/set-ai-usage-signing-secret.sql`. Never in git, never in chat. Without it usage recording fails closed and Claude is not called |
| `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` | 5-6 | Functions | no | Daily cap for development agents, US cents. **Default 50** |
| `AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | 5-6 | Functions | no | Daily cap per organization for hotel agents, US cents. **Default 25** |
| `AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | 5-6 | Functions | no | Daily cap for all hotels together, US cents. **Default 25** |
| `OPEN_METEO_API_KEY` | not used | - | yes if ever set | Free Open-Meteo needs no key. Leave unset (a key means a paid commercial plan) |

Variable names above were read from `netlify/lib/**` on 2026-12-14; defaults come from the code constants (owner decision 2026-12-14, ADR-013). Re-check if those files change.

Rules: never prefix a secret with `VITE_` (it would be bundled into public JS). `VITE_*` values are baked in at build time, so changing them requires a new deploy. Do not paste secrets into chat; enter them in the dashboard. Placeholders live in `.env.example`.

## 4. Hosted Supabase setup [OWNER]

1. Create a project at https://supabase.com (Free plan). Note the project ref, the URL and the **publishable** key (Project Settings > API Keys). Do not copy the secret key anywhere.
2. Link and push migrations from the repo (the CLI is a dev dependency):
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push        # CLI v3: add --remote if prompted; confirm the prompt
   ```
   Never change the hosted schema by hand; always through migrations.
3. **Authentication > URL Configuration**
   - Site URL: `https://<site>.netlify.app` (or the custom domain).
   - Redirect URLs: `https://<site>/auth/callback` (add `http://localhost:5173/auth/callback` only for local dev).
4. **Authentication > Providers > Email**: keep "Confirm email" **on** (required by ARCHITECTURE.md section 8).
   **Auth hardening — must match the local config** (security review finding #3; the hosted defaults are weaker and the browser check alone is not enforcement). Set all of the following, then verify them before go-live:
   - **Authentication > Providers > Email (or Auth > Policies):** minimum password length **10**; password requirements **lowercase, uppercase letters and digits**.
   - **Secure password change:** on.
   - **Secure email change** (double confirmation): on.
   - **Alternative:** run `npx supabase config push`, which pushes the `auth` section of `supabase/config.jsonc` to the linked project. Review its diff prompt before confirming.
5. **Google provider** (optional until the owner wants it):
   - Google Cloud Console > Google Auth Platform: configure branding and audience; scopes `openid`, `userinfo.email`, `userinfo.profile`.
   - Create an OAuth client of type **Web application**. Authorized JavaScript origin: `https://<site>`. Authorized redirect URI: the callback URL shown on the Supabase Dashboard Google provider page (`https://<project-ref>.supabase.co/auth/v1/callback`).
   - Paste Client ID and Client Secret into the Supabase Dashboard (Providers > Google). They are never stored in Netlify or this repo.
6. **Content-Security-Policy:** the header in `netlify.toml` keeps `connect-src 'self' https://*.supabase.co` only as an outer bound (`img-src` is `'self'`; no realtime `wss:` and no Open-Meteo, weather is server-side). `npm run build` additionally injects `<meta http-equiv="Content-Security-Policy" content="connect-src 'self' https://<project-ref>.supabase.co">` into `dist/index.html` from `VITE_SUPABASE_URL` (Vite plugin `build/supabaseCsp.ts`; Vera F3). A browser enforces every delivered policy, so the pinned meta narrows the header wildcard to your one project ([MDN CSP, multiple policies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP); [W3C CSP3 8.1](https://www.w3.org/TR/CSP3/#multiple-policies)). Only the origin is used; the build fails if the value is not `https://<ref>.supabase.co` or a loopback `http://` origin, and warns (injecting nothing) if it is unset, so **set `VITE_SUPABASE_URL` in Netlify before the first deploy**. `frame-ancestors` is not honored in a meta tag, so it stays in the header. The static `/offline.html` is covered by the header policy only. If realtime is added later, add `wss://<project-ref>.supabase.co` to the plugin deliberately. After `npm run build`, `python3 scripts/check_netlify_toml.py` asserts the pin and the absence of a wildcard in `dist/index.html`.
7. Super administrator: after the owner signs up, run `supabase/manual/promote-super-admin.sql` once in the SQL editor. Never auto-promote.
8. **Free-plan caveat:** free Supabase projects are paused after 1 week of inactivity (https://supabase.com/pricing, retrieved 2026-12-14). Restore the project in the dashboard before any demo; a paused project makes sign-in and `/api/me` fail.

## 5. Credit budget (Netlify Free)

- Free plan: 300 credits/month, a hard limit. Running out pauses all sites on the account.
- A production deploy costs about 15 credits, so about 20 production deploys/month (docs/research/netlify.md).
- Budget: roughly 20 deploys/month. Batch commits to `main`. Phase 6 console commits each cost a deploy.
- Check usage in Netlify: Team settings > Billing. Alerts exist at 50%, 75%, 100%.
- Re-verify these numbers on https://www.netlify.com/pricing/ before relying on them (volatile).

## 6. Verifying a deploy (do not report success without this)

1. Netlify dashboard > Deploys: the latest deploy is **Published** (API: `GET /api/v1/sites/{site_id}/deploys`, `state: "ready"`). Not verified for HotelSync: the full state enum.
2. `curl -sS https://<site>/api/health` must return JSON `{"ok":true,"service":"hotelsync","time":"..."}`. **If it returns HTML, the SPA rewrite shadowed the function: stop and investigate** (see note in `netlify.toml`; the docs do not state rewrite-vs-function order explicitly).
3. `curl -sSI https://<site>/` shows `content-security-policy`, `strict-transport-security`, `x-content-type-options`, `x-frame-options`, `referrer-policy`, `permissions-policy`, and `cache-control: no-cache` for `/index.html`; `/assets/*` shows `immutable`.
4. `curl -sS -o /dev/null -w '%{http_code}' https://<site>/api/me` must be `401` without a token; with a real session token it must be `200` (sign in via the SPA, then call with `Authorization: Bearer <access token>` from the browser dev tools; do not paste tokens into chat).
5. Open the site, sign up, confirm the email, sign in. Check the browser console for CSP violations.
6. Steps 2-4 and the bundle secret scan are automated by `scripts/verify_deploy.mjs` (section 11). It does not replace step 1 (deploy state) or step 5 (manual sign-in).

## 7. Rollback

- Fast: Netlify > Deploys > pick the last good deploy > **Publish deploy** (instant, no rebuild, no credits for a rollback publish; verify in the pricing docs).
- Source: `git revert <commit>` on the branch and merge via PR (owner authorizes merges to `main`). Never force-push.
- Database: migrations are forward-only; ship a corrective migration, never edit the hosted schema by hand.
- Stop auto-publishing during an incident: Deploys > **Lock publishing**.

## 8. Local development and tests

```bash
npm run build                       # tsc + vite build
npx tsc -p tsconfig.functions.json --noEmit
npx vitest run netlify              # unit tests (Supabase mocked)
python3 knowledge/netlify-engineer/examples/02-netlify-toml-validation/validate_toml.py netlify.toml
python3 scripts/check_netlify_toml.py          # asserts CSP/headers/redirects (vite preview applies none of them, so e2e cannot)
# Live test against the local Supabase stack (needs `npx supabase start`, migrations applied, .env.local):
node --experimental-strip-types --env-file=.env.local netlify/tests/live-me.mts
```

The Netlify CLI is not a project dependency. `npx netlify-cli dev --offline` was tried on 2026-12-14 and fails in this sandbox: its edge-functions proxy downloads Deno from a blocked host. `netlify build` has not been run. Handlers are tested by importing them, and end-to-end through `scripts/dev-functions.mjs`, a local stand-in that does not apply `netlify.toml` headers. Function unit tests live in `netlify/tests/functions/`, because Netlify deploys every file in `netlify/functions/` as a function; `check_netlify_toml.py` enforces that.

## 9. Not yet verified

- Any real Netlify build, deploy, header delivery or function routing (including function-vs-rewrite precedence).
- Hosted Supabase `db push`, Auth URL settings and Google sign-in.
- Whether Free-plan limits quoted above have changed since 2026-12-14.
- `scripts/verify_deploy.mjs` has never run against a real Netlify deploy. Its deployed-mode logic was exercised only against a local mock server built from `netlify.toml` (section 11).

## 10. Free-tier checklist and costs

**Costs: nothing in this setup requires a paid plan.** Netlify Free, Supabase Free, GitHub Free and Open-Meteo (free, non-commercial, no key) are enough. The only possible spend is **Anthropic API usage**, which stays off until `AI_LIVE_ENABLED=true`. Recommendation to the owner: before ever enabling it, set a monthly spend limit in the Anthropic Console (menu path not verified here), in addition to the daily caps above. Do not buy credits, add-ons, auto recharge, extra concurrent builds, a custom domain registration or a Supabase Pro upgrade without explicit approval.

Sources read (retrieved 2026-12-14):

- Netlify credit-based plans: https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans.md and https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work.md
- Netlify Functions limits: https://docs.netlify.com/build/functions/configuration.md ("Default values" table)
- Netlify background functions: https://docs.netlify.com/build/functions/background-functions.md
- Supabase plans: https://supabase.com/pricing
- Supabase Auth rate limits: https://supabase.com/docs/guides/auth/rate-limits.md

### Netlify Free

| Item | Value (as read) | Meaning for HotelSync |
|---|---|---|
| Monthly credits | 300, **hard limit, no auto recharge** | When used up, **all sites on the account are paused** ("Site not available") until the next cycle |
| Production deploy | 15 credits each | about 20 production deploys/month |
| Deploy previews, branch deploys, failed deploys | not metered | free of credits |
| Web requests | 2 credits per 10,000 requests | |
| Web bandwidth | 20 credits per GB | 1 GB costs as much as about 1.3 deploys; the SPA is small, but watch it |
| Functions compute | 10 credits per GB-hour (serverless, scheduled and background) | functions run at 1024 MB by default; no per-invocation count limit is listed |
| Function limits | 60 s synchronous, 15 min background, 30 s scheduled, 6 MB buffered request/response payload, 1024 MB memory | long Claude calls must be background functions (when AI is enabled) |
| Concurrent builds | 1 | builds queue, never run in parallel |
| Private projects, password protection, audit logs, smart secret detection | not on Free | do not rely on them. Standard secret scanning is a separate feature: keep it on and confirm in the UI |

Not found on the pages above: a separate **build-minutes** limit. The credit table lists no build-minute meter, so builds appear to cost only the 15-credit production deploy. Research blocker: not verified beyond that table. Confirm in the Netlify UI usage page after the first deploys. The credit figures can change; re-check https://www.netlify.com/pricing/ before the first deploy.

### Supabase Free

| Item | Value (as read) | Meaning for HotelSync |
|---|---|---|
| Inactivity | projects **paused after 1 week of inactivity**; limit of 2 active projects | restore the project in the dashboard before a demo. Sign-in and `/api/me` fail while paused |
| Database | 500 MB per project | demo data only; fine |
| Monthly active users | 50,000 | fine |
| Egress | 5 GB (+5 GB cached) | fine for a demo |
| Storage | 1 GB | not used yet |
| Backups | automatic backups and point-in-time recovery **not included** | keep migrations and `supabase/seed` in git as the source of truth |
| **Auth email** | **2 emails per hour with the built-in email provider, on every plan** (changeable only with custom SMTP or a Send Email hook) | "Confirm email" is required (section 4), so only about 2 signup/reset emails per hour work. Create demo users slowly, or the owner decides on a custom SMTP provider (check its free tier first; no purchase without approval) |
| Auth request limits (per IP) | sign-ups/sign-ins/recover/resend 30 per 5 min; token endpoint 150 per 5 min; verify 30 per 5 min; per-user confirmation/reset 60 s between requests | shared IPs (a classroom or demo network) can hit 429; wait and retry |

Plan limits change; re-read https://supabase.com/pricing and the rate-limit page before a demo.

### GitHub and Open-Meteo

- GitHub: Free. The console commit flow uses one fine-grained token for `Drobens3/HotelSync` (Contents read/write, no Workflows); GitHub rate limits are not researched here (not verified in this task).
- Open-Meteo: the free API needs no key and is for non-commercial use with the attribution "Weather data by Open-Meteo.com" (CC BY 4.0). Commercial use needs a paid plan, which is out of scope. Weather is cached server-side (`/api/weather`). Terms were not re-read in this task (see `docs/research/open-meteo.md`).

### Pre-deploy checklist

- [ ] Owner created Netlify (Free) and Supabase (Free) accounts. No site or project exists yet.
- [ ] Production branch is `main` (owner authorized merging; `main` exists). Merges still need the owner's go-ahead.
- [ ] Env vars from section 3 set in the Netlify UI. `AI_LIVE_ENABLED` unset or `false`. `AI_USAGE_SIGNING_SECRET` set only when AI is to be enabled.
- [ ] `npm run build`, `npm test`, `npm run typecheck`, `python3 scripts/check_netlify_toml.py` pass locally.
- [ ] Secret scan clean (see `CLAUDE.md`).
- [ ] After deploy: `node scripts/verify_deploy.mjs https://<site>.netlify.app` exits 0, deploy state confirmed `ready`, manual sign-in tested.
- [ ] Anthropic Console monthly spend limit set before `AI_LIVE_ENABLED=true` is ever used.

## 11. Post-deploy smoke check: `scripts/verify_deploy.mjs`

Read-only: GET requests only, no authentication, no AI calls, no writes.

```bash
npm run build                                              # so dist/ exists for the bundle scan
node scripts/verify_deploy.mjs https://<site>.netlify.app  # deployed mode
node scripts/verify_deploy.mjs http://127.0.0.1:4173       # local mode against `npm run preview`
```

Options: `--local` (force local mode), `--dist <dir>` (default `dist`), `--toml <file>` (default `netlify.toml`). Exit code: 0 = no FAIL, 1 = at least one FAIL, 2 = usage error.

Checks (deployed mode): HTTPS and http-to-https redirect; every `[[headers]]` value for `/*` in `netlify.toml` matches the response exactly; CSP has no `unsafe-inline`/`unsafe-eval`, `frame-ancestors 'none'` and `img-src 'self'`; HSTS; SPA deep links (`/login`, `/dashboard`, `/rooms`, `/agents`, an unknown path) return 200 HTML containing the app; `/index.html` revalidates; `/manifest.webmanifest` and `/sw.js` content types, `/sw.js` not long-cached; hashed `/assets/*` immutable; the served `index.html` carries exactly one CSP meta pinning `connect-src` to one Supabase origin; `/api/health` returns JSON `{ok:true,service:"hotelsync"}` and is not cacheable (HTML here means the SPA rewrite shadowed the function); `/api/hotel-agents` and `/api/me` return 401 without a token and are not cacheable; the served bundles and local `dist/assets` contain no `sk-ant-`, `ghp_`, `github_pat_`, `sb_secret_`, `service_role`, a decoded `eyJ...` JWT whose `role` claim is `service_role` (Vera F7), private-key blocks or secret variables assigned a value. Variable names alone (for example help text saying "add ANTHROPIC_API_KEY in Netlify") are allowed. If you export a real secret value in your own shell, the script also checks that it is absent from the bundle; it never prints values.

Local mode reports as N/A (honestly, not as pass): HTTPS/HSTS, header comparison with `netlify.toml`, cache-control rules, manifest content-type, and all `/api/*` checks, because `vite preview` applies no `netlify.toml` headers and serves no Functions.

Result record (2026-12-14, this branch): local mode against `vite preview`: 11 passed, 0 failed, 10 N/A. Deployed mode has **not** run against a real site; its logic was exercised only against a throwaway mock server built from `netlify.toml` (32 passed; the 2 expected failures were plain-http checks).

