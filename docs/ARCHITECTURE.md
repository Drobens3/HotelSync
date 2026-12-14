# HotelSync Architecture

Owner: Rowan (software-architect). Reviewed by Vera (security-engineer). Status: **Phase 3 baseline** (2026-12-14).
Decisions referenced: [DECISIONS.md](DECISIONS.md) ADR-001…ADR-018. Research: [research/](research/).

## 1. System overview

```mermaid
flowchart LR
  subgraph Browser["Browser / installed PWA"]
    SPA["Vite + React SPA<br/>(publishable key only)"]
    SW["Service worker (Phase 7)<br/>never caches /api or auth"]
  end
  subgraph Netlify
    CDN["Static assets (dist/)"]
    FN["Netlify Functions /api/*<br/>(TypeScript, verify JWT)"]
  end
  subgraph Supabase
    AUTH["Supabase Auth<br/>email/password + Google"]
    PGRST["Data API (PostgREST)"]
    DB[("Postgres + RLS")]
  end
  OM["Open-Meteo (Phase 4)"]
  CL["Claude API (Phases 5–6)"]
  GH["GitHub API (Phase 6)"]

  SPA -->|HTTPS| CDN
  SPA -->|sign in / tokens| AUTH
  SPA -->|user JWT, RLS-filtered| PGRST --> DB
  SPA -->|user JWT| FN
  FN -->|user JWT, RLS-filtered| PGRST
  FN -.->|server-side key| OM
  FN -.->|ANTHROPIC_API_KEY| CL
  FN -.->|GITHUB_TOKEN, after approval| GH
  GH -->|push to main| Netlify
```

**Trust boundaries:**
- The browser is untrusted.
- Every data request carries the user's Supabase JWT, and Postgres RLS decides what rows are visible.
- Netlify Functions re-verify the JWT and act **as the user** (publishable key + user token). No function uses the Supabase secret/service-role key in Phase 3, and the Development Agent Console never will (ADR-011).

## 2. Repository layout (Phase 3)

| Path | Purpose |
|---|---|
| `index.html`, `src/` | Vite + React + TypeScript SPA (ADR-002) |
| `src/lib/` | Supabase client, auth context, typed data access |
| `src/routes/` | Route components (pages) |
| `src/components/` | Shared UI (app shell, navigation, form controls) |
| `public/` | Static assets (icons, `_headers` not used — headers live in `netlify.toml`) |
| `netlify/functions/<name>.mts` | Netlify Functions (modern `export default` + `config.path`) |
| `netlify/lib/` | Shared server code (auth guard, HTTP helpers) — not deployed as functions |
| `netlify.toml` | Build, publish, functions dir, SPA rewrite, security headers |
| `supabase/config.jsonc` | Local Supabase stack config (auth URLs, Google provider via env) |
| `supabase/migrations/` | Ordered SQL migrations (schema, RLS, functions) |
| `supabase/seed.sql` | Local-only seed (test users are **not** created here) |
| `supabase/manual/promote-super-admin.sql` | The only way to create the super administrator |
| `supabase/tests/` | SQL security tests run against the local stack |
| `e2e/` | Playwright end-to-end tests against the local stack |
| `backend/`, `frontend/` | Phase 0 prototype, reference only (ADR-001) |

## 3. Identity, tenancy and roles

- **Identity:** `auth.users` (Supabase Auth). A trigger creates `public.profiles` for every new user with `platform_role = 'user'`.
- **Platform role:** `profiles.platform_role` ∈ {`user`, `super_admin`}.
  - Users cannot change it: column-level `UPDATE` is granted only on `display_name`.
  - Only `supabase/manual/promote-super-admin.sql`, run by the owner in the SQL editor, can set it.
  - It never comes from `user_metadata`.
  - super_admin grants the Development Agent Console (Phase 6). It does **not** grant access to any hotel's guest data.
- **Tenant:** an `organizations` row (a hotel company).
  - Users belong to organizations through `organization_members (organization_id, user_id, role)`.
  - Membership roles: `owner`, `manager`, `front_desk`, `housekeeping`, `accountant`, `viewer`.
- **Property:** `properties` belong to an organization. All hotel data carries both `organization_id` and `property_id`.
- **Creating a hotel:** a signed-in user calls `public.create_organization(...)`. It creates the organization, makes the caller `owner`, creates the first property and, optionally, loads the fictional "HotelSync Grand Hotel" demo data into **that new tenant**.
  - Each user can create at most 3 organizations; this is abuse protection.
  - There is no shared demo tenant: one tenant's demo data is never visible to another.

## 4. Data model (Phase 3)

All ids are `uuid` (`gen_random_uuid()`). Timestamps are `timestamptz` (UTC). Stay dates are `date`, in the property's timezone. Money is `bigint` minor units + `char(3)` currency.

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id → auth.users`, `display_name`, `platform_role`, `created_at` | Created by trigger |
| `organizations` | `id`, `name`, `slug` unique, `created_by`, `created_at` | |
| `organization_members` | `organization_id`, `user_id`, `role`, PK(org,user) | |
| `properties` | `id`, `organization_id`, `name`, `timezone`, `currency`, `latitude`, `longitude`, `address`, `city`, `country`, `total_rooms` | lat/lon for Open-Meteo (Phase 4) |
| `room_types` | `id`, `organization_id`, `property_id`, `code`, `name`, `base_rate_minor`, `max_occupancy` | unique(property_id, code) |
| `rooms` | `id`, `organization_id`, `property_id`, `room_type_id`, `number`, `floor`, `status` (`available`, `occupied`, `dirty`, `clean`, `inspected`, `out_of_order`, `out_of_service`) | unique(property_id, number) |
| `guests` | `id`, `organization_id`, `property_id`, `first_name`, `last_name`, `email`, `phone`, `vip`, `notes` | PII; demo data is fictional |
| `reservations` | `id`, `organization_id`, `property_id`, `confirmation_code`, `guest_id`, `room_type_id`, `room_id` (nullable), `check_in`, `check_out`, `status` (`pending`, `confirmed`, `checked_in`, `checked_out`, `cancelled`, `no_show`), `adults`, `children`, `total_minor`, `currency`, `source` | `check_out > check_in`; **exclusion constraint**: no two active reservations on the same `room_id` with overlapping `daterange(check_in, check_out)` |
| `audit_logs` | `id`, `organization_id`, `actor_id`, `action`, `entity`, `entity_id`, `details jsonb`, `created_at` | Insert-only via functions; members can read their org's logs |

Phase 4 adds folios/ledger, housekeeping tasks, maintenance, and full reservation workflows. Phase 5 adds hotel agent tables.

## 5. Authorization model (RLS)

- **RLS is enabled on every table in `public`.** No table is readable by `anon`.
- **Helpers** live in schema `private`, which is not exposed through the Data API. They are `security definer`, `stable`, `set search_path = ''`, and EXECUTE is granted to `authenticated` only:
  - `private.is_org_member(org uuid) → boolean`
  - `private.has_org_role(org uuid, roles text[]) → boolean`
- **Policies wrap helpers in `(select …)`** so they run once per statement (Supabase guidance).
- **Read access:** members can `select` rows of their organizations.
- **Write access in Phase 3:**
  - `rooms.status` can be updated by `owner`, `manager`, `front_desk` and `housekeeping`.
  - `guests` and `reservations` can be inserted and updated by `owner`, `manager` and `front_desk`.
  - Organization, property, membership and room-type changes go through `owner`/`manager` policies.
  - Deletes are not allowed. Data is cancelled or archived instead.
- **Tenant integrity:** a row's `organization_id` must match its `property_id`'s organization. This is enforced by composite foreign keys `(property_id, organization_id) → properties(id, organization_id)`, so a member of org A cannot attach a row to a property of org B even with a forged `organization_id`.
- **RPCs** in `public` are `security invoker` wrappers around `private` `security definer` implementations.
  - Each implementation re-checks `auth.uid()`, validates every argument and writes an `audit_logs` row.
  - The wrapper keeps the privileged function out of the exposed schema. EXECUTE on the wrapper is granted to `authenticated` only.
  - Phase 3 RPCs:
    - `create_organization(p_org_name text, p_property_name text, p_timezone text, p_currency text, p_with_demo_data boolean) returns uuid` (the new organization id)
    - `get_dashboard(p_property_id uuid, p_business_date date) returns jsonb`. This one is `security invoker`, so RLS applies.

### `get_dashboard` JSON contract
```json
{
  "property": {"id": "…", "name": "…", "timezone": "…", "currency": "USD"},
  "business_date": "2026-12-14",
  "rooms": {"total": 150, "by_status": {"available": 0, "occupied": 0, "dirty": 0, "clean": 0, "inspected": 0, "out_of_order": 0, "out_of_service": 0}},
  "occupancy": {"occupied": 0, "sellable": 0, "percent": 0.0},
  "arrivals": {"expected": 0, "checked_in": 0},
  "departures": {"expected": 0, "checked_out": 0},
  "in_house": 0,
  "revenue": {"room_revenue_today_minor": 0, "adr_minor": 0, "revpar_minor": 0}
}
```
- `sellable` = total rooms − (`out_of_order` + `out_of_service`).
- `in_house` counts reservations with status `checked_in` where `check_in <= d < check_out`.
- `room_revenue_today_minor` is the sum, over in-house reservations, of `total_minor / nights`, using integer division.
- `adr_minor` = `room_revenue_today_minor / in_house`, or 0 when no one is in house.
- `revpar_minor` = `room_revenue_today_minor / sellable`, or 0 when nothing is sellable.

## 6. Netlify Functions (Phase 3)

| Route | Auth | Purpose |
|---|---|---|
| `GET /api/health` | none | Liveness: `{ ok: true, service: "hotelsync", time }`. Never returns config or secrets |
| `GET /api/me` | Bearer user JWT | Verifies the token (Supabase `auth.getClaims`), then reads the caller's profile and memberships **as the user** (RLS). Returns `{ user: {id, email}, platform_role, memberships: [{organization_id, organization_name, role}] }` |

Shared guard: `netlify/lib/auth.ts` exports `requireUser(req)`.
- It returns `{ userId, email, token, supabase }`, where `supabase` is a client bound to the caller's token.
- On failure it throws an `HttpError(401)`.
- Errors use the shape `{ error: { code, message } }`.
- Responses set `Cache-Control: no-store`.

Server env vars: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, set in the Netlify UI. Variables in `netlify.toml` do not reach Functions.

## 7. SPA (Phase 3)

| Route | Access | Content |
|---|---|---|
| `/` | public | Landing: what HotelSync is, sign in / create account |
| `/login` | public | Email + password, "Continue with Google", link to sign-up and reset |
| `/signup` | public | Email, password (≥10 chars, upper+lower+digit), display name; shows "check your email" |
| `/reset-password` | public | Request a reset email |
| `/auth/callback` | public | Completes the OAuth/PKCE or email-link exchange, then redirects |
| `/update-password` | signed in (recovery) | Set a new password |
| `/onboarding` | signed in, no membership | Create a hotel (optionally with demo data) |
| `/dashboard` | member | Dashboard for the selected property (`get_dashboard`) |
| `/rooms` | member | Room list with status (read-only in Phase 3) |
| `/settings` | member | Profile (display name), organization and property info, memberships |
| `/admin` | super_admin | Platform status page (role confirmation) |
| `/agents`, `/hotel-agents` | — | Not built in Phase 3 (Phases 6 and 5); not linked from navigation yet |

**Rules:**
- Navigation shows only features that work.
- Planned features are not shown as buttons. If they are listed at all, they are labelled as planned and are not clickable.
- Session state comes from `supabase.auth.onAuthStateChange`.
- Route guards are UX only; authorization is enforced by RLS and the Functions.

## 8. Risks and mitigations (Phase 3)

| Risk | Mitigation |
|---|---|
| Cross-tenant data exposure | RLS on all tables; composite FKs; negative SQL tests and an e2e test with two users |
| Self-promotion to super_admin | Column-level grants; trigger ignores metadata; SQL test proves `permission denied` |
| Abuse of free sign-up (many orgs) | Max 3 orgs per user; Supabase auth rate limits; email confirmation required |
| Leaking keys | Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are bundled; secret scan before commit; no service-role key used |
| Free Supabase project pauses after inactivity | Documented in DEPLOYMENT.md; the owner reactivates it before a demo |
| Netlify credit budget (~20 production deploys/month) | Deploy previews off by default; batch commits (ADR-006) |

## 9. PWA (Phase 7)

Owner: Pip (pwa-mobile-engineer). Files: `public/manifest.webmanifest`, `public/sw.js`, `public/offline.html` + `offline.css`, icons in `public/`, `src/pwa/register.ts`, `src/components/{OfflineBanner,UpdateToast}.tsx`. Icons are generated by `scripts/generate_pwa_icons.py`.

- **Installable:** manifest with `id`, `start_url=/dashboard`, `scope=/`, `display=standalone`, 192/512 and maskable 512 icons; `apple-touch-icon` and `apple-mobile-web-app-*` meta tags for iOS.
- **What the service worker caches:** only the static shell (`/`, `/index.html`, `/offline.html`, icons, manifest; versioned `hotelsync-shell-<v>`) and hashed `/assets/*` (cache-first, `hotelsync-assets-<v>`). Navigations are network-first and fall back to the cached `index.html`, then `offline.html`.
- **What it never touches:** non-GET requests, cross-origin requests (Supabase, Open-Meteo), `/api/*`, `/.netlify/functions/*`, and any request with an `Authorization` header. The Cache API ignores HTTP cache headers, so these rules live in `sw.js` code. Hotel data, tokens and AI conversations are never stored offline.
- **Updates:** registered in production builds only, with `updateViaCache: 'none'`. A new worker waits; `UpdateToast` offers "Reload", which sends `SKIP_WAITING` and reloads once. Old `hotelsync-*` caches are deleted on `activate`. Bump `VERSION` in `sw.js` when caching rules or the precache list change.
- **Offline UX:** `OfflineBanner` (navigator.onLine) says changes can't be saved; `useOnlineStatus()` is available to disable mutating controls. `clearPwaCaches()` should be called on sign-out.
- **Tests:** Vitest (`src/pwa/register.test.ts`, `src/components/OfflineBanner.test.tsx`) and real-Chromium `e2e/pwa.spec.ts` via `playwright.pwa.config.ts`. iOS Safari is not covered by automated tests; verify on a real device.

## 10. Phase 10 — free in-app operations expansion (ADR-017)

Status: design accepted 2026-12-14. The data layer is built in `supabase/migrations/20261220000001_operations_expansion.sql` (API contract: [DATABASE.md](DATABASE.md), "Operations expansion"), and ADR-017 was amended to match it. The agent tools are still being implemented. Payments, subscriptions and channel integrations are **not** part of this phase (ADR-018, Proposed).

**New data areas and where they live.** All new data lives in Supabase Postgres. No new external service, secret or Netlify environment variable is added.

| Area | Lives in | Writes | Reads |
|---|---|---|---|
| Maintenance work orders | `public` tenant table (`organization_id`, `property_id`, optional `room_id`) | `public` invoker RPC → `private` definer impl + `audit_logs` | RLS, members of the organization |
| Inventory items | `public` tenant table | RPC (`owner`/`manager`) | RLS, every member; `list_inventory` gives stock without costs |
| Inventory stock ledger | `public` **append-only** table (deny-modification trigger, like `folio_entries`) | movement RPC only (housekeeping: `usage` only); corrections are compensating rows | RLS without housekeeping (rows carry unit costs); on-hand = `sum(delta)` |
| Staff shifts | `public` tenant table (member `user_id`, `shift_date` + local wall-clock `time`s; overlap excluded on a local `tsrange`, DST ignored; soft cancel) | RPC (`owner`/`manager`) | RLS: owner/manager see all, others their own; staffing summary (aggregates) for every member |
| Forecast | nothing stored; invoker wrapper → definer impl with role check computes the ADR-017 pickup-average formula on request | — | `owner`, `manager`, `front_desk`, `accountant`, `viewer` |
| Analytics reports | nothing stored; one fixed report RPC (invoker wrapper → definer impl with role check) | — | `owner`, `manager`, `accountant`, `viewer` |

Rules that carry over unchanged:
- Composite foreign keys to `properties(id, organization_id)`.
- No client `INSERT`/`UPDATE`/`DELETE` grants on the new tables.
- No guest PII and no link to `guests` (so ADR-014 does not need to grow).
- Money is integer minor units + currency; quantities are integers in a base unit.

```mermaid
flowchart LR
  subgraph Browser["Browser (untrusted)"]
    UI["Maintenance / Inventory / Shifts / Forecast / Reports pages"]
  end
  subgraph Netlify
    HA["/api/hotel-agents/* (existing)<br/>Max, Ivo, Sam, Rhea, Ada"]
  end
  subgraph Supabase
    RPC["public invoker RPCs<br/>(validate, role check)"]
    PRIV["private definer impls<br/>+ audit_logs"]
    T[("work orders · items · stock ledger (append-only) · shifts<br/>RLS by organization")]
  end
  UI -->|user JWT| RPC
  HA -->|"read tools: user JWT"| RPC
  HA -->|"write tools: proposal only;<br/>runs after hash-bound human approval, as approver"| RPC
  RPC --> PRIV --> T
  PRIV -->|"forecast / reports / summaries (read-only, role-checked)"| T
  RPC -->|"list_shifts (security invoker, RLS)"| T
```

**Agent tool flow: unchanged.** The upgraded agents (maintenance, inventory, staff-management, revenue, analytics) use the same runtime as the other hotel agents ([AI_AGENTS.md](AI_AGENTS.md), "Runtime design"):
- role-filtered tools;
- server-injected `organization_id`/`property_id`;
- read tools run as the user;
- write tools only create a proposal, which runs after a hash-bound, single-use, expiring approval by a human in the tool's `approver_roles`;
- the ADR-013/016 spending caps and signed usage records apply.

Rhea's forecast tool is read-only; Rhea still cannot change rates. Ada has only the fixed report RPCs, with no free-form queries. Hotel agents still get no GitHub, deploy or SQL tools (ADR-003).

**Risks and mitigations (Phase 10):**

| Risk | Mitigation |
|---|---|
| Stock rewritten to hide losses | Append-only ledger + trigger; compensating entries only; audit log |
| Negative or double-counted stock under concurrent movements | Row lock on the item in the movement RPC; `insufficient stock` unless an owner/manager `count`/`adjustment`; optional idempotency key, unique per organization (derived from the proposal for agent writes) |
| Guest PII leaking into free-text fields | Length caps, UI guidance, no guest foreign key; Vera reviews (cannot be fully enforced in the database) |
| Forecast mistaken for a guarantee | Inputs returned with every value; UI labels it an estimate; formula pinned by tests |
| Agent writes without consent (prompt injection) | Existing proposal → hash-bound approval flow; validator checks that every new write tool has `approver_roles` |
| Database growth on the free plan (500 MB) | Small integer rows; growth to be measured after deployment (not measured yet) |
