# HotelSync deployment: owner checklist (free tiers only)

Owner of this document: Finn (netlify-engineer). Rewritten 2026-12-14.

**Status (2026-12-14): deployment in progress.**
- Netlify site created by the owner: **https://hotelsyncio.netlify.app** (project `hotelsyncio`, connected to GitHub, deploys `main`). The first build (`de3f16c`) was published before the environment variables existed, so it shows the "not configured" screen; the owner then added the four section-A variables.
- Supabase project created by the owner: `https://psdvamseszdenssiobxb.supabase.co` (Free). On 2026-12-14 the session applied all 22 migrations unchanged, in order, through the Supabase Management API (recorded in `supabase_migrations.schema_migrations`). Verified: 24 public tables, all with RLS; 48 public functions; the profile trigger is on `auth.users`; no users and no super_admin yet. Anonymous RPC calls are refused with 42501.
- Auth URLs set by the session: Site URL `https://hotelsyncio.netlify.app`, redirect `https://hotelsyncio.netlify.app/auth/callback`. Remaining owner steps: 8–12 (sign up, promote the one super_admin, sign in). Google OAuth not configured.

Everything below was checked against the code, the local build and the vendors' documentation (retrieved 2026-12-14). Section "What is not verified" at the end lists the gaps.

**Cost: 0.** Netlify Free, Supabase Free, GitHub Free, Google Cloud OAuth client (free) and Open-Meteo (free, no key) are enough. The app runs with **AI off** (`AI_LIVE_ENABLED` unset): no Anthropic key, no signing secret, no spend. Live AI (step 13) and the GitHub token (step 14) are optional; step 13 is the only paid thing and is entirely your choice.

**Rules for this checklist.** Never paste a secret, password or token into Claude chat; enter them only in the dashboards named below. Do not buy credits, add-ons, a custom domain or a Pro plan. Do not run `supabase config push` or `supabase db reset --linked` against the hosted project. The full variable reference is [`docs/ENVIRONMENT.md`](ENVIRONMENT.md).

Placeholders: `<project-ref>` = the 20-letter Supabase project reference; `<site>` = the Netlify project name you choose in step 5 (site URL `https://<site>.netlify.app`).

---

## Part 1. From zero to a verified live site

### Step 1. Accounts and tools (about 10 minutes)

1. **GitHub**: you already own `Drobens3/HotelSync`. The production branch is `main`. Merging the development branch into `main` needs your explicit go-ahead (it is the branch Netlify will deploy).
2. **Supabase**: sign up at https://supabase.com. **Use the email address you will also use to sign up in HotelSync.** Reason: Supabase's built-in email service only delivers to addresses that belong to your Supabase organization's team ([Supabase SMTP docs, retrieved 2026-12-14](https://supabase.com/docs/guides/auth/auth-smtp.md)), so your own address works for the confirmation email and a stranger's does not.
3. **Netlify**: sign up at https://app.netlify.com (log in with GitHub). Pick the **Free** plan. Do not enter payment details for add-ons.
4. **Google Cloud** (only if you want the "Sign in with Google" button, step 7): a normal Google account is enough.
5. **On your computer**: Node 22 or newer and git. In the repository root:

```bash
node --version          # must print v22 or higher
git checkout main && git pull
npm ci
```

### Step 2. Create the Supabase project

1. Supabase dashboard > **New project**. Organization: your personal one. Name: `hotelsync`.
2. **Database password**: click generate, store it in your password manager. You need it once in step 4. Never send it to chat.
3. **Region**: choose one near you and your audience. Netlify Functions default to US East (Ohio, `cmh`), so US East is the lowest-latency pairing for the functions and is a reasonable default unless your audience is elsewhere ([Netlify functions configuration, retrieved 2026-12-14](https://docs.netlify.com/build/functions/configuration.md)).
4. Plan: **Free**. The Free plan allows 2 active projects ([Supabase pricing, retrieved 2026-12-14](https://supabase.com/pricing)).
5. When the project is ready, note (do not paste into chat):
   - **Project ref**: Project Settings > General > Reference ID.
   - **Project URL** `https://<project-ref>.supabase.co`.
   - **Publishable key** `sb_publishable_...`: Project Settings > API Keys. Do **not** copy the secret key anywhere; this app never uses it.

### Step 3. Pre-flight: database extensions

Supabase dashboard > **Database > Extensions**. Make sure these are enabled (switch them on if they show as off; both are free):

- `pgcrypto`: the first migration now creates it (`create extension if not exists pgcrypto with schema extensions`), so this is only a check.
- `supabase_vault` (Vault): the same migration reads `vault.decrypted_secrets` when it is created, so the `vault` schema must exist.

`btree_gist` and `pgcrypto` are created by the first migration (`create extension if not exists btree_gist with schema extensions`); nothing to do. Supabase lists `btree_gist`, `pgcrypto` and Vault among its extensions ([extensions page](https://supabase.com/docs/guides/database/extensions), [Vault](https://supabase.com/docs/guides/database/vault.md), retrieved 2026-12-14); the documentation does not state a plan restriction for them. If `db push` in step 4 fails with a message about `vault` or `hmac`, come back here, enable the extension, and run `db push` again (it is safe to repeat; applied migrations are skipped).

### Step 4. Link the project and apply the migrations

The Supabase CLI is pinned in `package.json` (3.6.0), so `npx supabase` needs no global install. In CLI v3, `db push` targets the **local** database unless you pass `--remote`.

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote --dry-run
```

`login` opens a browser. `link` asks for the database password from step 2. The dry run only prints the pending migrations (every file in `supabase/migrations/`, in name order, starting with `20261214000001_identity.sql`); read the list, then apply them:

```bash
npx supabase db push --remote
```

Confirm the prompt. Do **not** add `--include-seed`: `supabase/seed.sql` is local-only and contains no data, and the app does not depend on it. Demo data is created per hotel by the `create_organization(..., with_demo_data)` function that the migrations already contain (step 10). `db push` applies the seed only with `--include-seed` ([CLI reference](https://supabase.com/docs/reference/cli/introduction) and `npx supabase db push --help` on 3.6.0, 2026-12-14).

Check: Supabase dashboard > **Database > Migrations** lists every migration, and **Table Editor** shows tables such as `organizations`, `properties`, `reservations` with the RLS badge on. Never change the hosted schema by hand; ship a new migration instead.

### Step 5. Netlify: import from GitHub, set variables, deploy

1. Netlify > **Add new project > Import an existing project > GitHub**. Authorize, select `Drobens3/HotelSync`.
2. **Project name**: type the name you want (it becomes `https://<site>.netlify.app`).
3. **Branch to deploy**: `main`. The build settings come from `netlify.toml`; the form should show build command `npm run build`, publish directory `dist`, functions directory `netlify/functions`. Do not change them.
4. **Environment variables**: add these four **before** the first deploy. Leave "Contains secret values" **off** for all four (they are public by design and appear in the bundle; flagging them would make Netlify's secret scan fail the build, see `docs/ENVIRONMENT.md` section D).

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the `sb_publishable_...` key |
| `SUPABASE_URL` | same URL |
| `SUPABASE_PUBLISHABLE_KEY` | same key |

   Add nothing else. In particular leave `AI_LIVE_ENABLED` **unset** (AI stays off) and do not add `ANTHROPIC_API_KEY`.
5. Click **Deploy**. If Netlify already started a build before you added the variables, wait for it, then **Deploys > Trigger deploy > Deploy project** (that costs 15 more credits; you have 300 per month).
6. Wait until the deploy shows **Published** (build log ends successfully). If the log says the build failed, open it and fix the first error; the usual cause is a missing or malformed `VITE_SUPABASE_URL` (the build requires `https://<project-ref>.supabase.co`).
7. Leave deploy previews off (Project configuration > Build & deploy > Continuous deployment) so unreviewed branches never build with live variables. This is a safety choice, not a saving: deploy previews and branch deploys are not metered ([Netlify credit-based plans, retrieved 2026-12-14](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans.md)).
8. Keep Netlify's standard secret scanning on (default). Do not set `SECRETS_SCAN_ENABLED=false`.

Quick check now (before any Supabase setting): open `https://<site>.netlify.app`. The landing page must load. Then:

```bash
curl -sS https://<site>.netlify.app/api/health
```

Expected JSON: `{"ok":true,"service":"hotelsync","time":"..."}`. **If you get HTML instead**, the SPA fallback is shadowing the function; stop and report it (this exact precedence is documented only indirectly, see "What is not verified").

### Step 6. Supabase Auth: URLs and sign-in rules

Supabase dashboard > **Authentication > URL Configuration** ([redirect URL docs](https://supabase.com/docs/guides/auth/redirect-urls.md)):

- **Site URL**: `https://<site>.netlify.app`
- **Redirect URLs**: add exactly `https://<site>.netlify.app/auth/callback`. Do not add wildcards or localhost entries (the app always returns to `${origin}/auth/callback`, `src/lib/authFlow.ts`).

Then **Authentication > Sign In / Providers > Email** (the menu label has changed between dashboard versions; the Email provider settings are what you want; [password docs](https://supabase.com/docs/guides/auth/password-security.md)). The hosted defaults are weaker than the local config, and the browser check alone is not enforcement, so set:

- **Confirm email**: on.
- **Minimum password length**: 10.
- **Password requirements**: lowercase, uppercase and digits (same as `password_requirements = "lower_upper_letters_digits"` in `supabase/config.jsonc`).
- **Secure password change** and **Secure email change** (double confirmation): on.

Do not use `supabase config push` for this: the local `config.jsonc` has `site_url` `127.0.0.1`, localhost redirect URLs and Google switched on with dummy env secrets, and a push would overwrite the hosted values. Leaked-password protection is Pro-only and is not needed.

### Step 7. Google sign-in (optional; skip if email/password is enough)

1. https://console.cloud.google.com > create a project (free). **Google Auth Platform**: set **Branding**, **Audience**, and under **Data Access (Scopes)** make sure `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` are present ([Supabase Google guide, retrieved 2026-12-14](https://supabase.com/docs/guides/auth/social-login/auth-google.md)).
2. **Clients > Create client > Web application**.
   - Authorized JavaScript origin: `https://<site>.netlify.app` (no path).
   - Authorized redirect URI: copy it from Supabase dashboard > **Authentication > Sign In / Providers > Google** (it is `https://<project-ref>.supabase.co/auth/v1/callback`).
3. Copy the Client ID and Client Secret **only into the Supabase Google provider page**, switch the provider on and save. They never go into Netlify, the repo or chat.
4. If the Audience is "Testing", add your own Google account as a test user. Publishing the app to production mode is not required for a demo.

### Step 8. First sign-up (this creates your account)

1. Open `https://<site>.netlify.app/signup`. Use the same email as your Supabase account (step 1.2). The password needs 10+ characters with upper case, lower case and a digit.
2. Open the confirmation email and click the link. You land on `/auth/callback` and are signed in.
3. Email limits to know (built-in Supabase mail): **2 messages per hour in total, team-member addresses only** ([rate limits](https://supabase.com/docs/guides/auth/rate-limits.md), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp.md); retrieved 2026-12-14). One sign-up for you is fine. If the mail does not arrive, wait an hour before retrying and check spam. Extra demo users (a receptionist, a guest account) will **not** receive confirmation mail. Do **not** add demo users as members of your Supabase organization: team members get dashboard access to the whole database and the project's secret keys. Instead use Google sign-in (step 7), or configure a free custom SMTP provider in Authentication > Emails > SMTP Settings (check the provider's free tier first; custom SMTP raises the limit to 30 messages per hour per the same page).

### Step 9. Promote yourself to super_admin (once)

Exactly one super administrator may exist; nobody is promoted automatically.

1. Print the script and copy it:

```bash
cat supabase/manual/promote-super-admin.sql
```

2. Supabase dashboard > **SQL Editor > New query**, paste it, change **only** the line `v_target_email constant text := 'CHANGE-ME@example.com'` to your email, run it.
3. Expected: `NOTICE: promoted 1 account to super_admin` and one row listing your email. It refuses (changing nothing) if the email is unknown, ambiguous, or another super admin exists. Re-running is a no-op.
4. Reload the app; the navigation shows **Admin** and **Dev Agents** entries (super_admin only, `src/components/AppShell.tsx`).

### Step 10. Create the hotel with demo data

1. In the app you are sent to **Onboarding** (`/onboarding`). Enter organization and property names, timezone and currency.
2. Keep **"Load the fictional HotelSync Grand Hotel demo data (150 rooms)"** ticked. It is fictional demo data only, never real guests.
3. Submit. You land on the dashboard with rooms, reservations, folios and housekeeping tasks. The demo property has coordinates (Miami Beach, fictional), so the weather card works and shows the attribution "Weather data by Open-Meteo.com". A hotel created without demo data has no coordinates and gets a "no coordinates" message.

### Step 11. Run the automated smoke check

From the repository root on your computer (read-only; GET requests only; no sign-in, no AI):

```bash
npm run build
node scripts/verify_deploy.mjs https://<site>.netlify.app
echo "exit code: $?"
```

The first command rebuilds `dist/` so the script can scan the bundle; build without your Supabase variables if you like, since only public values would be present anyway. Required result: **exit code 0 and no `FAIL` line**. `WARN` and `N/A` lines do not fail the check; read them. What it checks: HTTPS, every security header equals `netlify.toml`, CSP rules, SPA deep links, cache rules, manifest and service worker types, the pinned Supabase origin in `index.html`, `/api/health` JSON, `401` on `/api/me` and `/api/hotel-agents` without a token, and no secret patterns in the served bundles. It does **not** check the Netlify deploy state or sign-in; step 12 does.

### Step 12. Manual verification (do all four before calling it live)

1. Netlify > **Deploys**: latest production deploy is **Published**.
2. Browser: sign out, sign in with email/password (and Google if configured). Open the browser console; there must be **no CSP violation** messages.
3. Open Rooms, Reservations, Housekeeping and the dashboard weather card; each loads data.
4. Open `/hotel-agents`: it must show the banner "Live AI is switched off to avoid any cost ..." (`src/routes/HotelAgents.tsx`). That confirms AI is off.

Record the date and result in `docs/PROGRESS.md`. Do not call the site "deployed" before steps 11 and 12 pass.

### Step 13. Optional and paid (your choice): turn on live AI later

The app is complete without this. Claude calls cost money from Anthropic and are **not** covered by any free tier; Netlify and Supabase stay free either way. Do this only if you decide to.

1. https://console.anthropic.com: create an account and an API key; add credits only if you choose to. **Set a monthly spend limit in the Console before enabling anything** (the exact menu path was not verified here; look under Settings > Limits). The app's own daily caps (defaults 50 cents/day dev agents, 25 cents/day per hotel, 25 cents/day all hotels) are an additional guard, not a replacement.
2. On your computer generate the signing secret (it stays on your machine until you paste it into the two dashboards):

```bash
openssl rand -hex 32
```

3. Supabase SQL Editor: print the script with `cat supabase/manual/set-ai-usage-signing-secret.sql`, paste it, replace only the `v_secret` line with the generated value, run it, expect `NOTICE: ai_usage_signing_secret stored`, then clear the editor, do not save the query as a snippet, and delete it from saved snippets or query history if the editor kept it. Alternative: create a Vault secret named `ai_usage_signing_secret` on the dashboard's Vault page instead of running the script. (This script needs the migrations from step 4 and the Vault extension from step 3.)
4. Netlify > Environment variables: add `ANTHROPIC_API_KEY` and `AI_USAGE_SIGNING_SECRET` (the **same** value as step 3), both ticked **Contains secret values**. Optionally override the daily caps (`AI_DAILY_BUDGET_CENTS_*`, see `docs/ENVIRONMENT.md`).
5. Add `AI_LIVE_ENABLED` = `true` **last**, then Deploys > Trigger deploy. (Variables apply only to new deploys.)
6. Test with one short message in `/hotel-agents`; check the Anthropic Console usage page afterwards.
7. To switch AI off again: delete `AI_LIVE_ENABLED` (or set it to anything but `true`) and redeploy.

Chat calls are synchronous with a 50 s abort inside Netlify's 60 s limit (`netlify/functions/dev-agent-chat.mts`); no background or scheduled functions are used.

### Step 14. Optional: GitHub token for the Development Agent Console

Only needed if you want the super_admin console to commit approved proposals. The console's proposals come from AI chat, so it is mainly useful together with step 13 (Inference from the code layout; not tested).

1. GitHub > Settings > Developer settings > Personal access tokens > **Fine-grained tokens** > Generate. Repository access: **Only select repositories > HotelSync**. Permissions: **Contents: Read and write** (Metadata: Read). **No** Workflows, no Administration. Set an expiry (for example 90 days).
2. Netlify > Environment variables: `GITHUB_TOKEN` (ticked secret), `GITHUB_OWNER` = `Drobens3`, `GITHUB_REPO` = `HotelSync`, `GITHUB_BRANCH` = `main`. Redeploy. Choosing `main` means every approved console commit goes live without a pull request. If you prefer a review step, set `GITHUB_BRANCH` to a separate branch (for example `agent-console`) and merge it to `main` by pull request.
3. Each approved commit to `main` triggers a production deploy (15 credits), so about 20 per month fit in the Free plan. Optional: `NETLIFY_API_TOKEN` (secret; a Netlify personal access token can act on your whole Netlify account, so set the shortest expiry offered, or skip it) and `NETLIFY_SITE_ID` for deploy-status reads.

### Step 15. Keep it alive for demos

- Supabase Free projects are **paused after 1 week of inactivity** ([pricing](https://supabase.com/pricing), retrieved 2026-12-14). While paused, sign-in, `/api/me` and every data page fail. Before a demo, open the Supabase dashboard; if it shows "Paused", click **Restore project** and wait. What exactly counts as activity, and how long a paused project stays restorable, was not verified. Open the app once a week before important dates.
- Netlify Free has a hard 300-credit monthly limit; if it is used up, all sites on the account are paused until the next cycle (limits table below). Check Netlify > Usage & billing before a demo.

---

## Part 2. Reference

### Free-tier limits that matter (sources retrieved 2026-12-14; re-check before relying on them)

| Item | Limit | Source | What it means here |
|---|---|---|---|
| Netlify credits | 300/month, hard limit, no auto recharge | [credit-based plans](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans.md) | Account pauses when exhausted |
| Production deploy | 15 credits each | same | About 20 deploys per month; batch merges to `main` |
| Deploy previews, branch deploys, failed deploys | not metered | same | Free of credits |
| Web requests / bandwidth | 2 credits per 10,000 requests; 20 credits per GB | same | The SPA is small; fine for a demo |
| Functions compute | 10 credits per GB-hour, 1024 MB default | same, [usage](https://docs.netlify.com/build/functions/usage-and-billing.md) | No per-invocation limit listed on Credit plans |
| Function limits | 60 s synchronous, 15 min background, 30 s scheduled, 6 MB buffered payload | [functions configuration](https://docs.netlify.com/build/functions/configuration.md) | App uses only synchronous functions |
| Background functions | available on Credit-based plans "including Free" | [background functions](https://docs.netlify.com/build/functions/background-functions.md) | Not used by this app |
| Concurrent builds | 1 | credit-based plans | Builds queue |
| Not on Free | smart secret detection, password protection, audit logs, per-variable scopes, memory/region settings | credit-based plans, functions docs | Nothing here depends on them; standard secret scanning still works |
| Supabase pausing | after 1 week of inactivity; 2 active projects | [pricing](https://supabase.com/pricing) | Step 15 |
| Supabase size | 500 MB database, 50,000 MAU, 5 GB egress; backups not included | pricing | Fine for demo data; migrations in git are the source of truth |
| Supabase auth email | 2 messages/hour on every plan with built-in provider; default server delivers only to team addresses and "is not meant for production use" | [rate limits](https://supabase.com/docs/guides/auth/rate-limits.md), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp.md) | Step 8 |
| Open-Meteo | free, no key, non-commercial, CC BY 4.0 attribution; called server-side only and cached | `docs/research/open-meteo.md` (terms not re-read in this audit) | Commercial use would need a paid plan |

Not found in the documentation read: a separate Netlify build-minutes limit (the credit table lists none) and the Supabase pause-restore window. Confirm in the Netlify usage page after the first deploys.

### What gets deployed

- Static Vite SPA from `dist/`. Netlify Functions from `netlify/functions/` (`/api/health`, `/api/me`, `/api/weather`, `/api/dev-agents*`, `/api/hotel-agents*`), bundled with esbuild on Node 22 (`netlify.toml`). All are synchronous; none is background or scheduled.
- Redirects: only the SPA fallback `/* -> /index.html 200`. Functions are routed by their own `config.path` (`/api/...`), not by redirects.
- Headers: CSP (`connect-src 'self' https://*.supabase.co`, narrowed at build time to your exact project by the `<meta>` pin from `VITE_SUPABASE_URL`, `build/supabaseCsp.ts`), HSTS, nosniff, frame denial, referrer and permissions policies; `no-cache` for `index.html`, `sw.js`, manifest; immutable cache for `/assets/*`. The browser never calls Open-Meteo, so no entry exists for it.
- No Supabase secret/service-role key is used anywhere (ADR-011).

### Rollback

- Fast: Netlify > Deploys > pick the last good deploy > **Publish deploy** (instant, no rebuild). Stop auto-publishing during an incident with **Lock publishing**.
- Source: `git revert <commit>` and merge by pull request with your authorization. Never force-push.
- Database: migrations are forward-only; ship a corrective migration.

### Local checks (no deploy, free)

```bash
npm run build
python3 scripts/check_netlify_toml.py
python3 scripts/validate_docs.py
npm test && npm run typecheck
```

`check_netlify_toml.py` asserts the headers, redirects and the CSP pin in `dist/index.html`. The Netlify CLI is not a project dependency and `netlify build` has not been run (the CLI's edge proxy needs a download that this sandbox blocks).

### What is not verified

- Any real Netlify build, header delivery or function routing, including whether the `/*` SPA rewrite or the functions win for `/api/*`. Netlify documents that functions with a `config.path` run "regardless of whether static files exist there", but not the order against redirect rules; step 5 and `verify_deploy.mjs` test it on the first deploy.
- Hosted `db push` of the whole migration set. Local `supabase db reset` and `npm run test:db` cover the SQL; hosted-only differences (extensions, roles) are why step 3 exists.
- Exact dashboard labels for password rules, SMTP and Vault (they change between versions) and whether team invitations are free.
- Google sign-in end to end.
- That the Netlify secret scan ignores the non-secret `VITE_*` values (derived from the documentation, not tested).
- `scripts/verify_deploy.mjs` has never run against a real site; its deployed mode was exercised only against a local mock built from `netlify.toml`.
- Whether Free-plan limits have changed since 2026-12-14.

### Where the old section numbers went

Other documents may still cite older section numbers of this file: old section 4 (Supabase) is now steps 2-4, 6-7 and 9; old section 10 (limits and costs) is the limits table above; old section 11 (`verify_deploy.mjs`) is step 11, with full check list in the header comment of `scripts/verify_deploy.mjs`.
