# HotelSync deployment guide

Owner: Finn (netlify-engineer). Status: **written in Phase 3. No deployment has been done.** No Netlify site, no hosted Supabase project and no Google OAuth client exist yet. Every step marked **[OWNER]** needs the project owner (account access, secrets or approval). Nothing here has been run against Netlify or hosted Supabase; the local tests are listed in section 9.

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
6. In **Site configuration > Build & deploy > Deploy previews** keep previews off by default (ADR-006) to save credits.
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
| `AI_DAILY_BUDGET_CENTS_*` | later | Functions | no | spending guards |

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
6. **Content-Security-Policy:** `netlify.toml` allows `https://*.supabase.co` in `connect-src`. Once the project ref is known, narrow it to `https://<project-ref>.supabase.co wss://<project-ref>.supabase.co` (security review finding #8).
7. Super administrator: after the owner signs up, run `supabase/manual/promote-super-admin.sql` once in the SQL editor. Never auto-promote.
8. **Free-plan caveat:** free Supabase projects are paused after 1 week of inactivity (docs/research/supabase.md). Restore the project in the dashboard before any demo; a paused project makes sign-in and `/api/me` fail.

## 5. Credit budget (Netlify Free)

- Free plan: 300 credits/month, a hard limit. Running out pauses all sites on the account.
- A production deploy costs about 15 credits, so about 20 production deploys/month (docs/research/netlify.md).
- Budget: roughly 20 deploys/month. Batch commits to `main`; keep deploy previews off. Phase 6 console commits each cost a deploy.
- Check usage in Netlify: Team settings > Billing. Alerts exist at 50%, 75%, 100%.
- Re-verify these numbers on https://www.netlify.com/pricing/ before relying on them (volatile).

## 6. Verifying a deploy (do not report success without this)

1. Netlify dashboard > Deploys: the latest deploy is **Published** (API: `GET /api/v1/sites/{site_id}/deploys`, `state: "ready"`). Not verified for HotelSync: the full state enum.
2. `curl -sS https://<site>/api/health` must return JSON `{"ok":true,"service":"hotelsync","time":"..."}`. **If it returns HTML, the SPA rewrite shadowed the function: stop and investigate** (see note in `netlify.toml`; the docs do not state rewrite-vs-function order explicitly).
3. `curl -sSI https://<site>/` shows `content-security-policy`, `strict-transport-security`, `x-content-type-options`, `x-frame-options`, `referrer-policy`, `permissions-policy`, and `cache-control: no-cache` for `/index.html`; `/assets/*` shows `immutable`.
4. `curl -sS -o /dev/null -w '%{http_code}' https://<site>/api/me` must be `401` without a token; with a real session token it must be `200` (sign in via the SPA, then call with `Authorization: Bearer <access token>` from the browser dev tools; do not paste tokens into chat).
5. Open the site, sign up, confirm the email, sign in. Check the browser console for CSP violations.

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
# Live test against the local Supabase stack (needs `npx supabase start`, migrations applied, .env.local):
node --experimental-strip-types --env-file=.env.local netlify/tests/live-me.mts
```

The Netlify CLI is not installed in this environment, so `netlify dev` / `netlify build` have not been run. Handlers are tested by importing them.

## 9. Not yet verified

- Any real Netlify build, deploy, header delivery or function routing (including function-vs-rewrite precedence).
- Hosted Supabase `db push`, Auth URL settings and Google sign-in.
- Whether Free-plan limits quoted above have changed since 2026-12-14.
