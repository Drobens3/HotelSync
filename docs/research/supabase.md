# Supabase — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (curl of official docs) for Sage (supabase-auth-engineer) and Ellis (database-engineer)

## Official sources

All pages below were fetched with `curl` as Markdown (`.md` variants, which Supabase serves for every guide page) unless noted. Redirects are noted as "from → to".

- https://supabase.com/llms.txt (site index; points to the docs index and `llms-full.txt`)
- https://supabase.com/docs/guides/auth.md (Auth overview)
- https://supabase.com/docs/guides/auth/passwords.md
- https://supabase.com/docs/guides/auth/redirect-urls.md
- https://supabase.com/docs/guides/auth/sessions/pkce-flow.md
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google.md (from `/auth/social-login/auth-google.md`)
- https://supabase.com/docs/guides/auth/managing-user-data.md
- https://supabase.com/docs/guides/database/postgres/row-level-security.md
- https://supabase.com/docs/guides/api/securing-your-api.md (Default privileges section)
- https://supabase.com/docs/guides/api/custom-claims-and-role-based-access-control-rbac.md (from `/database/postgres/custom-claims-...`)
- https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook.md (first part read)
- https://supabase.com/docs/guides/getting-started/api-keys.md (from `/api/api-keys.md`)
- https://supabase.com/docs/guides/auth/jwts.md
- https://supabase.com/docs/guides/auth/jwt-fields.md (downloaded, skimmed only)
- https://supabase.com/docs/guides/auth/signing-keys.md
- https://supabase.com/docs/guides/auth/server-side/creating-a-client.md
- https://supabase.com/docs/reference/javascript/auth-getuser (HTML, read via `fetchtext.py`; the `.md` variant returned 404)
- https://supabase.com/docs/reference/javascript/auth-getclaims (HTML, read via `fetchtext.py`)
- https://supabase.com/docs/guides/local-development/cli/getting-started.md
- https://supabase.com/docs/guides/local-development/cli/migrating-to-v3.md (first sections)
- https://supabase.com/docs/guides/local-development/database-migrations.md (from `/local-development/overview.md`)
- https://supabase.com/docs/guides/deployment/database-migrations.md
- https://supabase.com/docs/guides/local-development/seeding-your-database.md
- https://supabase.com/pricing.md
- https://supabase.com/docs/guides/platform/billing-on-supabase.md (downloaded, not used for facts below)

## Relevant findings

### Auth overview (auth.md)

- "Supabase Auth uses JSON Web Tokens (JWTs) for authentication" and "integrates with Supabase's database features, making it easy to use Row Level Security (RLS) for authorization." Methods: password, magic link, OTP, social sign-in, SSO. (https://supabase.com/docs/guides/auth.md)

### Password auth (auth/passwords.md)

Source for this subsection: https://supabase.com/docs/guides/auth/passwords.md
- "Email authentication is enabled by default." Email confirmation is on by default on hosted projects and off by default in local development/self-hosted (`auth.email.enable_confirmations` in config).
- Two flows: implicit and PKCE. "If you're using SSR, you're using the PKCE flow ... The implicit flow is the default in JavaScript."
- Sign-up: `supabase.auth.signUp({ email, password, options: { emailRedirectTo: 'https://example.com/welcome' } })`. The redirect "must be configured as a Redirect URL".
- PKCE email confirmation: template link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next={{ .RedirectTo }}`; the `/auth/confirm` endpoint calls `supabase.auth.verifyOtp({ type, token_hash })`. The example validates `next` stays on the same host (open-redirect guard).
- Sign-in: `supabase.auth.signInWithPassword({ email, password })`.
- Reset: `supabase.auth.resetPasswordForEmail(email, { redirectTo: 'http://example.com/account/update-password' })`. "To prevent user enumeration, `resetPasswordForEmail()` doesn't reveal whether an account exists."
- Change password page "should be accessible only to authenticated users"; call `supabase.auth.updateUser({ password: 'new_password' })`. Optional `current_password` is "available in `supabase-js` v2.102.0+".
- Email sending: the built-in email service "has a rate limit of 2 emails per hour, and availability is on a best-effort basis. For production use, you should consider configuring a custom SMTP server." Locally, the CLI captures every email in Mailpit.

### Redirect URLs (auth/redirect-urls.md)

Source: https://supabase.com/docs/guides/auth/redirect-urls.md
- `redirectTo` "should match the Redirect URLs list configuration. If `redirectTo` is missing or Supabase Auth doesn't allow it, Supabase Auth uses a fallback" (root of requesting site if allowed, else Site URL).
- Site URL must be changed "from `http://localhost:3000` to your production URL ... critical for email confirmations and password resets."
- Wildcards: `*` (non-separator chars), `**` (any chars), `?`; separators are `.` and `/`. "we recommend setting the exact redirect URL path for your site URL in production."
- Netlify: set `SITE_URL` to the official site URL and add `http://localhost:3000/**` and `https://**--my_org.netlify.app/**` for deploy previews.
- When using `redirectTo`, email templates may need `{{ .RedirectTo }}` instead of `{{ .SiteURL }}`.

### Login with Google (auth/social-sign-in/auth-google.md)

Source: https://supabase.com/docs/guides/auth/social-sign-in/auth-google.md
- Google Auth Platform console: configure Audience, Data Access (Scopes), Branding. Required scopes: `openid` (add manually), `.../auth/userinfo.email`, `.../auth/userinfo.profile` (default).
- Create OAuth client ID of type **Web application**. "Authorized JavaScript origins" = app URL (e.g. `https://example.com`; `http://localhost:<port>` for dev, remove in prod). "Authorized redirect URIs" = Supabase project callback URL, shown on the Dashboard Google provider page; locally `http://127.0.0.1:54321/auth/v1/callback`.
- Inference: the hosted callback follows the pattern `https://<project-ref>.supabase.co/auth/v1/callback` (the page says to copy it from the Dashboard; it does not print the hosted pattern verbatim).
- Paste Client ID and Client Secret into the Dashboard Google provider page.
- Code: `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'http://example.com/auth/callback' } })`. Callback route calls `supabase.auth.exchangeCodeForSession(code)`.
- "provide a `redirectTo` URL which points to a callback route. Add this URL to your redirect allowlist. If the URL isn't allowed, Supabase Auth ignores it and redirects elsewhere, usually to your Site URL."
- SSR caution: the `@supabase/ssr` browser client "always uses the PKCE flow" and stores the code verifier in cookies; `createClient` from `@supabase/supabase-js` "defaults to the implicit flow and stores the session in `localStorage`".
- Refresh token from Google requires `queryParams: { access_type: 'offline', prompt: 'consent' }`.

### PKCE (auth/sessions/pkce-flow.md)

Source: https://supabase.com/docs/guides/auth/sessions/pkce-flow.md
- "the code has a validity of 5 minutes and can only be exchanged for an access token once."
- "the code exchange must be initiated on the same browser and device where the flow was started." Two concurrent flows in one browser overwrite the verifier.
- `detectSessionInUrl: true` lets the client auto-exchange after redirect.

### Managing user data (auth/managing-user-data.md)

Source: https://supabase.com/docs/guides/auth/managing-user-data.md
- "the Auth schema is not exposed in the auto-generated API" — create your own `public` tables, reference `auth.users ... on delete cascade`, and only reference primary keys of Supabase-managed tables.
- Profile table + explicit grants + RLS:
  ```sql
  create table public.profiles (id uuid not null references auth.users on delete cascade, first_name text, last_name text, primary key (id));
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
  alter table public.profiles enable row level security;
  ```
- Trigger: `create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$ begin insert into public.profiles (id, ...) values (new.id, new.raw_user_meta_data ->> 'first_name', ...); return new; end; $$;` then `create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();`
- "If the trigger fails, it could block signups." Unqualified names under `search_path = ''` cause `Database error saving new user`.
- "Don't insert the profile from the client after sign-up ... the table has no insert policy." The trigger can insert because it is `security definer` and owned by `postgres`, "which bypasses Row Level Security."
- Policies: `using ( (select auth.uid()) = id )` for select; update uses `using` and `with check` with the same expression.
- Metadata on sign-up: `signUp({ ..., options: { data: { first_name: 'John' } } })` → stored in `raw_user_meta_data`.

### Row Level Security (database/postgres/row-level-security.md)

Source: https://supabase.com/docs/guides/database/postgres/row-level-security.md
- "A table in an exposed schema without RLS is readable and writable by any role with a grant on it. Enable RLS on every table in an exposed schema."
- Grants are checked before policies: "A missing grant raises a `42501` error before any policy runs."
- "A policy with no `to` clause applies to `public` ... including `anon`." Always add `to authenticated`.
- Performance: wrap helpers — `using ( (select auth.uid()) = user_id )` "causes an `initPlan` to be run by the Postgres optimizer, which allows it to 'cache' the results per-statement". Works for `auth.uid()`, `auth.jwt()` and `security definer` functions; only valid if the result does not depend on row data.
- "Add an index on every column your policies filter on." A composite PK `(team_id, user_id)` does not index `user_id`; add `create index ... on team_members (user_id)`.
- `auth.uid()` "returns `null` for any request whose JWT has no `sub` claim"; never add `or auth.uid() is null`.
- `auth.jwt()`: "creating an RLS policy that relies on the `user_metadata` claim can create security issues ... this information can be modified by authenticated end users." `raw_user_meta_data` "can be updated by the authenticated user using the `supabase.auth.updateUser()` function. It is not a good place to store authorization data." `raw_app_meta_data` "cannot be updated by the user".
- JWT claims can be stale: "even if you remove a user from a team and update the `app_metadata` field, that will not be reflected using `auth.jwt()` until the user's JWT is refreshed." Cookie JWT size: browsers limit 4096 bytes per cookie.
- Security definer helper pattern:
  ```sql
  create function private.has_good_role() returns boolean language plpgsql
  security definer set search_path = '' as $$ begin return exists (select 1 from public.roles_table where (select auth.uid()) = user_id and role = 'good_role'); end; $$;
  create policy "rls_test_select" on test_table to authenticated using ( (select private.has_good_role()) );
  ```
- "A `security definer` function in an exposed schema is callable over the Data API with the creator's privileges. Never create one in a schema listed under 'Exposed schemas'."
- Recursive policies raise `42P17`; break with a `security definer` `stable` SQL function `private.user_list_ids()` returning `setof uuid`, plus `revoke execute ... from public; grant usage on schema private to authenticated; grant execute ... to authenticated;` and policies `using ( id in (select private.user_list_ids()) )`.
- Views bypass RLS by default; use `create view ... with (security_invoker = true)` (Postgres 15+).
- Bypass: secret key → `service_role` with `bypassrls`. "A secret key bypasses RLS only when the request carries no user access token."
- Testing: docs recommend pgTAP tests under `supabase/tests/` run with `supabase test db`.

### Default privileges (api/securing-your-api.md)

Source: https://supabase.com/docs/guides/api/securing-your-api.md
- "On existing projects, new objects in `public` receive" `select, insert, update, delete, truncate, references, trigger` for `anon`, `authenticated`, `service_role`; functions get `execute`.
- "Supabase is changing the platform default to revoke these automatic grants so that exposure becomes opt-in." Dashboard toggle: Data API settings → disable **Automatically expose new tables**. Changes apply only to new objects.

### Custom claims & RBAC (api/custom-claims-and-role-based-access-control-rbac.md, auth-hooks/custom-access-token-hook.md)

- Pattern: enums `public.app_role`, `public.app_permission`; tables `public.user_roles (user_id uuid references auth.users on delete cascade, role app_role, unique (user_id, role))` and `public.role_permissions`; RLS enabled, no policies for `anon`/`authenticated`. (https://supabase.com/docs/guides/api/custom-claims-and-role-based-access-control-rbac.md)
- Hook: `public.custom_access_token_hook(event jsonb) returns jsonb language plpgsql stable` reads `event->>'user_id'`, sets `claims.user_role` with `jsonb_set`, returns event. Required grants: `grant execute ... to supabase_auth_admin; revoke execute ... from authenticated, anon, public; grant all on table public.user_roles to supabase_auth_admin;` plus policy `to supabase_auth_admin using (true)`. Enabled in Dashboard `Authentication > Hooks (Beta)`. (same URL)
- `public.authorize(requested_permission)` reads `auth.jwt() ->> 'user_role'`, declared `stable security definer set search_path = ''`; used as `using ( (SELECT authorize('channels.delete')) )`. (same URL)
- "The auth hook will only modify the access token JWT but not the auth response" — decode `session.access_token` (e.g. `jwt-decode`) to read claims client-side. (same URL)
- Required claims after hook: `iss, aud, exp, iat, sub, role, aal, session_id, email, phone, is_anonymous`; inputs include `authentication_method` (`oauth`, `password`, `token_refresh`, ...). (https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook.md)

### API keys (getting-started/api-keys.md)

Source: https://supabase.com/docs/guides/getting-started/api-keys.md
- Publishable `sb_publishable_...`: "Safe to expose online: web page, mobile or desktop app". Secret `sb_secret_...`: "Only use in backend components ... bypassing Row Level Security". `anon` / `service_role` are legacy JWT equivalents.
- "Supabase is deprecating the `anon` and `service_role` keys in early 2027."
- Role mapping: publishable + no user → `anon`; publishable + signed-in user → `authenticated`; secret → `service_role`.
- "A secret key doesn't work in a browser. Supabase matches on the `User-Agent` header and returns HTTP 401."
- New keys "aren't JWTs"; send them on the `apikey` header, not `Authorization: Bearer`.
- `.env` guidance: `*_PUBLIC_SUPABASE_PUBLISHABLE_KEY` may be bundled; `SUPABASE_SECRET_KEY` "Never prefix these, or your bundler will ship the key."

### Server-side JWT verification (jwts.md, signing-keys.md, SSR client, JS reference)

- `getUser()`: "performs a network request to the Supabase Auth server, so the returned value is authentic". (https://supabase.com/docs/reference/javascript/auth-getuser)
- `getClaims()`: verifies "against the server's JSON Web Key Set endpoint /.well-known/jwks.json which is often cached ... Prefer this method over GoTrueClient.getUser". Without asymmetric keys "it always sends a request to the Auth server". (https://supabase.com/docs/reference/javascript/auth-getclaims)
- "*Never* trust `supabase.auth.getSession()` inside server code"; asymmetric signing keys are "the default for new projects". (https://supabase.com/docs/guides/auth/server-side/creating-a-client.md)
- JWKS: `GET https://project-id.supabase.co/auth/v1/.well-known/jwks.json`; example with `jose` `createRemoteJWKSet` + `jwtVerify`. JWKS "does not return any keys if you are not using asymmetric JWT signing keys". HS256 projects should verify via `GET /auth/v1/user` with `apikey` + `Authorization: Bearer <JWT>`. (https://supabase.com/docs/guides/auth/jwts.md)
- Algorithms: ES256 (recommended), RS256, HS256 ("Not recommended for production"). JWKS cached 10 min at edge + up to 10 min in client libraries. Legacy JWT secret "No longer recommended". (https://supabase.com/docs/guides/auth/signing-keys.md)

### CLI, local dev and migrations

- `supabase init` then `supabase start` (Docker required). Project install: `npm install supabase --save-dev`, run via `npx supabase ...`; "requires Node.js 20 or later". Local ports: API `http://127.0.0.1:54321`, DB `postgresql://postgres:postgres@127.0.0.1:54322/postgres`, Studio `http://127.0.0.1:54323`. `supabase start` prints local publishable and secret keys. (https://supabase.com/docs/guides/local-development/cli/getting-started.md, https://supabase.com/docs/guides/getting-started/api-keys.md)
- CLI v3 is current: "Database commands target your local stack by default. Add `--remote` to reach your hosted project." "Commands that change a hosted project ask for confirmation. Unattended runs, such as CI, need `--yes`." `[inbucket]` must be renamed `[local_smtp]`. (https://supabase.com/docs/guides/local-development/cli/migrating-to-v3.md)
- Workflow: `supabase migration new create_employees_table` → `supabase/migrations/<timestamp>_create_employees_table.sql`; `supabase migration up`; `supabase db reset`; `supabase db diff -f <name>`; `supabase login`; `supabase link --project-ref <id>`; `supabase db push --remote`; `supabase db push --include-seed --remote`. "The golden rule: never change the remote database directly." (https://supabase.com/docs/guides/deployment/database-migrations.md, https://supabase.com/docs/guides/local-development/database-migrations.md)
- `db pull --remote` on pg-delta captures "Triggers on managed tables (such as a trigger on `auth.users` calling a function in `public`)". (https://supabase.com/docs/guides/local-development/database-migrations.md)
- Seeds: "executed the first time you run `supabase start` and every time you run `supabase db reset` ... after all database migrations". Default `supabase/seed.sql`; configurable via `[db.seed] sql_paths`. "only include data insertions in your seed files". (https://supabase.com/docs/guides/local-development/seeding-your-database.md)

### Free plan (pricing.md)

Source: https://supabase.com/pricing.md
- 50,000 MAU; 500 MB database size (Shared CPU, 500 MB RAM); 5 GB egress + 5 GB cached egress; 1 GB file storage.
- "Free projects are paused after 1 week of inactivity." "Limit of 2 active projects."
- No automatic backups, no PITR, no branching; Auth audit logs 24 hours.

## Technical limitations

- Default email service: 2 emails/hour, best effort (passwords.md). Sign-up confirmation and reset demos will hit this quickly; custom SMTP needed for anything beyond a demo.
- Free plan: 500 MB DB, 2 active projects, pause after 1 week of inactivity, no backups (pricing.md). Inference: a graded demo must be "woken" (or kept active) before presentation.
- PKCE code valid 5 minutes, single use, same browser only (pkce-flow.md).
- Custom claims in JWTs are stale until refresh; cookie JWTs must stay under ~4096 bytes (row-level-security.md). Keep per-org role lists out of the token.
- `security definer` functions must not live in an exposed schema and must set `search_path = ''` (row-level-security.md).
- Existing projects auto-grant table privileges to `anon`/`authenticated`; new-project default is changing (securing-your-api.md). Migrations must state grants explicitly to be correct under either default.
- Secret keys return 401 from browsers and are not JWTs (api-keys.md). Legacy keys deprecated early 2027.
- Local dev requires Docker and Node 20+ when using npx (cli getting-started).
- Hook configuration (custom access token hook) is a Dashboard/config step outside SQL migrations (rbac guide).

## Architecture implications for HotelSync

Current prototype (read from `/home/user/HotelSync/backend`):
- `backend/app/core/database.py` sets `set_config('app.current_org_id', :org, true)` per transaction; `0001_initial_schema.py` creates `tenant_isolation` policies `organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid` and connects as a non-owner app role so RLS always applies.
- Users are in a local `users` table with `organization_id` and `is_platform_admin`; passwords are Argon2 hashes; FastAPI issues its own JWTs (`app/security/tokens.py`) with `auth_tokens`/`user_sessions`; RBAC (`app/security/rbac.py`) has system roles including `platform_super_admin`, plus `roles`, `role_permissions`, `user_property_access`.

Mapping to Supabase:
- Identity moves to `auth.users`. Argon2 hashing, token issuance, `auth_tokens`, `user_sessions`, email verification/reset are replaced by Supabase Auth (`signUp`, `signInWithPassword`, `resetPasswordForEmail`, `updateUser`, `signInWithOAuth`). Inference: existing Argon2 hashes cannot simply be carried over; for an assignment, re-create seed users.
- The GUC `app.current_org_id` cannot be set by a browser calling PostgREST directly. The tenant is instead derived from the verified JWT: `(select auth.uid())` → membership rows. Inference: replace `users.organization_id` with an `organization_members (organization_id, user_id → auth.users, role_id, ...)` table, which also allows one person in several hotels' organizations.
- Policy shape changes from `organization_id = current_setting(...)` to `organization_id in (select private.user_org_ids())`, where `private.user_org_ids()` is a `security definer`, `stable`, `search_path = ''` function returning the caller's org ids (same structure as the docs' `private.user_list_ids()` recursion fix). Permission checks become `(select private.has_permission(org_id, 'reservations:edit'))`-style helpers reading `organization_members` + `role_permissions`.
- Fail-closed behaviour is preserved: `auth.uid()` is null for anon, so membership-based policies return nothing; add `to authenticated` on every policy.
- If a FastAPI or Netlify Function backend is retained, it should verify the Supabase access token (`getClaims()` / JWKS with `jose` or PyJWT against `/auth/v1/.well-known/jwks.json`) and call PostgREST with the user's token so RLS still applies. Using the secret key server-side bypasses RLS and moves tenant checks back into application code.
- Inference: the existing "active org" concept (one org per request) can stay as a client-side selection passed as a filter; RLS guarantees the user can only see orgs they belong to, so no GUC is needed.
- `platform_super_admin` / `is_platform_admin` maps to a `platform_role` column on `public.profiles` (or a `user_roles`-style table), not to `user_metadata`.

## Recommended implementation

1. Migrations in `supabase/migrations/` via `supabase migration new`; seeds (plans, permissions, system roles, demo hotel data) in `supabase/seed.sql`; test with `supabase db reset` and pgTAP in `supabase/tests/`.
2. `public.profiles (id uuid primary key references auth.users on delete cascade, full_name text, platform_role text not null default 'user' check (platform_role in ('user','super_admin')), created_at timestamptz default now())`, RLS enabled, explicit grants.
3. Trigger `public.handle_new_user()` (`security definer set search_path = ''`, schema-qualified names) inserts into `public.profiles` with only display fields from `raw_user_meta_data` (e.g. `full_name`). It must never read a role from metadata; `platform_role` always takes the column default.
4. Profile policies: select/update own row with `(select auth.uid()) = id`. Prevent self-escalation: Inference — either a column-level grant (`grant update (full_name) on public.profiles to authenticated`, no update on `platform_role`) or a `before update` trigger rejecting `platform_role` changes unless `current_user` is `postgres`. No insert/delete policy for clients.
5. Super admin promotion only by manual SQL run by the project owner (SQL editor or `psql` against the DB): `update public.profiles set platform_role = 'super_admin' where id = (select id from auth.users where email = '<owner email>');` Never in seed files committed with real emails, never via `user_metadata`/`raw_user_meta_data`, never via an API endpoint.
6. Helper functions in a non-exposed `private` schema: `private.is_super_admin()`, `private.user_org_ids()`, `private.has_org_permission(org uuid, perm text)`; all `stable security definer set search_path = ''`; `revoke execute ... from public; grant execute ... to authenticated; grant usage on schema private to authenticated`.
7. Tenant tables: `to authenticated using ( organization_id in (select private.user_org_ids()) )` and matching `with check`; index every `organization_id` and `organization_members.user_id`.
8. Frontend: `@supabase/supabase-js` (or `@supabase/ssr` if SSR) with `sb_publishable_...` only. Secret key only in Netlify Functions env vars, never prefixed `VITE_`/`NEXT_PUBLIC_`.
9. Auth config: Site URL = Netlify production URL; Redirect URLs = `http://localhost:<port>/**`, `https://**--<site>.netlify.app/**`, exact production callback `/auth/callback`. Google OAuth client (Web application) with redirect URI = Supabase callback from Dashboard and `http://127.0.0.1:54321/auth/v1/callback` locally.
SQL sketch (Inference: assembled from the official patterns above, not copied from one page):

```sql
create schema if not exists private;

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null references public.roles (id),
  primary key (organization_id, user_id)
);
create index organization_members_user_id_idx on public.organization_members (user_id);
alter table public.organization_members enable row level security;

create function private.user_org_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select organization_id from public.organization_members
  where user_id = (select auth.uid())
$$;
revoke execute on function private.user_org_ids() from public;
grant usage on schema private to authenticated;
grant execute on function private.user_org_ids() to authenticated;

create policy "members read reservations" on public.reservations
for select to authenticated
using ( organization_id in (select private.user_org_ids()) );
```

Key placement summary (from api-keys.md):

| Where | Key | Postgres role |
|---|---|---|
| Browser bundle (Netlify static site) | `sb_publishable_...` | `anon` / `authenticated` |
| Netlify Function / FastAPI (server env only) | `sb_secret_...` | `service_role` (bypasses RLS) |
| Legacy (avoid; deprecated early 2027) | `anon`, `service_role` JWTs | same as above |

10. Prefer table lookups in RLS over a custom access token hook (avoids stale claims and a Dashboard-only setting). Adopt the hook later only if performance requires it.

## Open questions and decisions

- Keep FastAPI (verify Supabase JWTs, forward user token) or move fully to browser → PostgREST + Netlify Functions? Decision for Rowan/architect.
- Do we keep property-level access (`user_property_access`) in RLS, or org-level only for the assignment?
- Column-level grant vs trigger guard for `platform_role` immutability (both are Inference; neither is an official Supabase recipe).
- Should super admins see all tenants through RLS (`or (select private.is_super_admin())`) or only via a server-side secret-key admin endpoint?
- Custom SMTP provider for confirmation/reset emails, or disable email confirmation for the demo project?
- Is the project newly created (opt-in grants) or existing (auto grants)? Migrations should be explicit either way.
- CLI v2 vs v3 pin in `package.json` (v3 changes `--remote` defaults).

## Research blockers

- `.md` variants of JS reference pages (`/docs/reference/javascript/auth-getuser.md`, `auth-getclaims.md`) returned 404; read the HTML via `fetchtext.py` instead.
- The hosted Google callback URL pattern is not printed verbatim on the Google guide (it says to copy it from the Dashboard); the pattern given above is marked Inference.
- Custom access token hook page and CLI v3 migration page were only partially read; JWT fields reference and billing pages were downloaded but not analysed.
- No live Supabase project or Docker run was available to verify behaviour; all findings are documentation-only.
