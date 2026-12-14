# Architecture Decision Records

Each record lists its status, context, decision, and consequences. "Proposed" decisions are confirmed after the agent interviews and the project owner's authorization.

---

## ADR-001 — Move the runtime to Netlify + Supabase; keep the Python prototype as reference

- **Status:** Accepted (required by the assignment). Details to be confirmed in the Software Architect interview.
- **Date:** 2026-12-14
- **Context:** The prototype uses FastAPI, Redis, and self-managed PostgreSQL, which need persistent servers. The assignment requires Netlify deployment without additional paid servers, plus Supabase Auth and PostgreSQL. Netlify Functions are short-lived serverless functions (see `docs/research/netlify.md`). They cannot host a persistent FastAPI process or Redis.
- **Decision:**
  - The backend is rewritten as **TypeScript Netlify Functions** (`netlify/functions/`).
  - Data lives in **Supabase PostgreSQL** with RLS based on `auth.uid()`.
  - Auth uses **Supabase Auth**.
  - Rate limiting and caching use Postgres tables, not Redis.
  - The Python backend is kept unchanged in `backend/` as a reference implementation. Its domain logic (schema, constraints, RBAC, metrics, seed) is ported, not discarded.
- **Consequences:** The Python tests stop guarding production code. Their scenarios are re-implemented as SQL/RLS tests and Playwright tests. Redis-based rate limiting is replaced by a Postgres fixed-window counter.

## ADR-002 — Frontend framework: Vite + React SPA

- **Status:** Accepted on 2026-12-14. The owner authorized Phase 3 ("go ahead with phase 3") after this recommendation was presented. The recommended option (B) was adopted as the default; the owner can still reverse it.
- **Context:** The prototype frontend is Next.js 16 (App Router). Netlify supports Next.js through its adapter, but SSR routes run as functions. That consumes function invocations on the Free plan and complicates the service worker and offline shell. The assignment's preferred stack is "Vite or an existing Netlify-compatible frontend framework". The required repository layout puts `src/`, `public/manifest.webmanifest`, `package.json`, and `netlify/functions/` at the root.
- **Options:**
  - (A) Keep Next.js on Netlify.
  - (B) Port to a Vite + React + React Router SPA at the repository root.
- **Recommendation:** **(B).** Reasons:
  - Static hosting plus Functions maps directly to the Free plan.
  - It is simpler to build an offline-capable PWA shell.
  - It matches the required layout.
  - Most prototype components are plain React client components (UI kit, charts, agent cards, layout) and port with minimal change. Next-specific pieces (`next/link`, `next/font`, `proxy.ts`, the server-rendered landing page) are small.
- **Consequences:** `frontend/` stays as reference until the port is complete. Route paths change: `/app/*` becomes `/dashboard`, `/hotel-agents`, and so on. The development console is at `/agents`.

## ADR-003 — Two separate AI agent systems

- **Status:** Accepted.
- **Decision:**
  - **Team A (Software Development Agents)** are Claude Code project subagents in `.claude/agents/` with knowledge in `knowledge/<agent-id>/`. They are reachable in the deployed app only through the super-admin **Development Agent Console** (`/agents`).
  - **Team B (Hotel Operations Agents)** are runtime agents defined in `src/agents/hotel-operations/` with knowledge in `knowledge/hotel-operations/<agent-id>/`. *(Amended 2026-12-14: as built, the definitions live in `hotel-agents/` (registry, tools, prompts) and the knowledge in `knowledge/hotel/`; see [AI_AGENTS.md](AI_AGENTS.md).)* They are available to hotel staff through `/hotel-agents`, according to RBAC.
- **Constraints:**
  - Hotel agents never receive GitHub or code tools.
  - Development agents never receive guest-record tools. Their repository context excludes seed data and the database.
  - Configuration tables are separate: `hotel_agent_*` vs `development_agent_*`.

## ADR-004 — The development agent registry is generated from `.claude/agents/`

- **Status:** Accepted.
- **Decision:** A build step (`scripts/build_dev_agent_registry.mjs`, run as `prebuild`) parses every `.claude/agents/*.md` file. It validates the frontmatter and emits `netlify/generated/dev-agents.json` (kept server-side so prompts stay out of the browser bundle), which contains id, name, model, skills, description, and a hash of the body. The console and Netlify Functions read only this generated registry, which keeps them consistent with the files. Because the generator runs as `prebuild`, every Netlify build regenerates the registry, so a deployed registry cannot be stale. *(Amended 2026-12-14: the original text said "CI fails if the registry is stale", but the project has no CI workflow; `prebuild` is the actual guarantee.)*

## ADR-005 — Model alias mapping

- **Status:** Accepted.
- **Decision:** Claude Code aliases in agent frontmatter map to Claude API model IDs in one server-side config:
  - `opus` → `claude-opus-5-5`
  - `sonnet` → `claude-sonnet-5-5`
  - `haiku` → `claude-haiku-5-5`

  Source: `docs/research/claude-api.md`, verified 2026-12-14. Changing a model is a one-line change, recorded in `docs/agent-brains.md`.

## ADR-006 — Live code changes are limited to an allow-list

- **Status:** Accepted (required by the assignment).
- **Decision:**
  - Development agents may propose changes only to paths matching a server-side allow-list: low-risk presentation components, public content pages, docs, and `public/content/`.
  - The allow-list file itself, auth/authorization code, `netlify/functions/**`, `supabase/**`, `.github/**`, `netlify.toml`, `package*.json`, env files, and `.claude/**` are denied.
  - Each approval binds to the SHA-256 of the proposal, the base commit SHA, and a 24-hour expiry.
  - Commits use the Git Data API with `force: false` (see `docs/research/github-rest-api.md`).

## ADR-007 — Weather provider: Open-Meteo

- **Status:** Accepted.
- **Decision:**
  - Weather data comes from the Open-Meteo Forecast API.
  - It is fetched only server-side, inside a Netlify Function.
  - Results are cached in Postgres per rounded coordinate pair and unit set.
  - Requests have a timeout, and the UI shows a graceful "weather unavailable" state.
  - Attribution is shown in the widget.

  Free usage is for the non-commercial academic demonstration; the commercial terms are in `docs/research/open-meteo.md`. Frankfurter and Nager.Date are listed as optional future integrations and are not dependencies.

## ADR-008 — Branch strategy

- **Status:** Accepted for now; revisit before Phase 9.
- **Decision:**
  - Development happens on `claude/wizardly-newton-irlke2`, and nothing is merged into `main` without the owner's authorization.
  - The Development Agent Console commits approved changes to the branch configured by `GITHUB_BRANCH`, which defaults to `main` for the demo, so Netlify redeploys.
  - If branch protection or rulesets on `main` require pull requests, the conflict is documented and the owner decides; protections are never bypassed.
- **2026-12-14:** the owner authorized the merge ("yes merge to main"). `main` was fast-forwarded from `5db9b69` to `b4f275e` with no force-push, and GitHub confirmed the new head.

## ADR-009 — Network access for research and the weather API

- **Status:** Accepted.
- **Decision:** The cloud development environment's network allowlist was extended, with the owner's approval through the environment prompt, to these hosts:
  - Open-Meteo API hosts
  - official documentation sites: Netlify, Supabase, GitHub Docs, MDN, Playwright, OWASP, and the Vibe Coding API directory

  No other hosts were added.

## ADR-010 — Local Supabase stack for real auth and RLS tests

- **Status:** Accepted (2026-12-14).
- **Context:** No hosted Supabase project is connected yet, and secrets must not be pasted into chat. Mocked authentication would not prove RLS or Auth behaviour.
- **Decision:**
  - Run the official local stack (`supabase start`, CLI 3.6.0, pinned as a devDependency) in Docker, with Postgres, GoTrue Auth, PostgREST, Kong and Mailpit.
  - SQL security tests and Playwright end-to-end tests run against it.
  - In the cloud container, images were pulled from Docker Hub, because the ECR blob CDN is not on the network allowlist.
- **Consequences:**
  - Tests exercise real Supabase Auth (sign-up, email confirmation through Mailpit, sign-in) and real RLS.
  - Google sign-in can only be tested up to the redirect to Google; the full Google flow needs the owner's Google Cloud credentials in the hosted project.

## ADR-011 — No Supabase secret / service-role key in the application runtime

- **Status:** Accepted (2026-12-14).
- **Decision:**
  - Browser and Netlify Functions use the publishable key plus the signed-in user's JWT, so RLS always applies.
  - Privileged operations (creating an organization, seeding demo data) are `security invoker` RPC wrappers in `public` that call `security definer` implementations in the non-exposed `private` schema, with explicit `auth.uid()` checks and audit logs.
- **Consequences:** No secret key needs to be stored in Netlify for Phases 3–4. If a later feature truly needs one, it requires a new ADR and Vera's review.

## ADR-012 — Demo data is created per tenant, on request

- **Status:** Accepted (2026-12-14).
- **Decision:**
  - The fictional "HotelSync Grand Hotel" is not a shared tenant.
  - `create_organization(..., p_with_demo_data => true)` seeds the demo property into the caller's own new organization: 150 rooms, room types, fictional guests and reservations around the current date.
  - A user may create at most 3 organizations.
- **Consequences:** Every demo user gets an isolated hotel, and the demo also demonstrates tenant isolation. Demo data uses fictional names and `example.com` addresses only.

## ADR-013 — AI spending caps and the live-AI switch

- **Status:** Accepted (owner decision, 2026-12-14). This supersedes the earlier proposal of $5/$2 per day.
- **Decision:**
  - **Live AI is OFF by default.** No Claude request is sent unless `AI_LIVE_ENABLED` is exactly `true`. Having `ANTHROPIC_API_KEY` set is not enough. While the switch is off, the UI says AI is switched off, and nothing is sent or charged.
  - **Daily caps** in whole cents (UTC day):

    | Variable | Default | Applies to |
    |---|---|---|
    | `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` | **50** ($0.50) | development agents |
    | `AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | **25** ($0.25) | each hotel |
    | `AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS` | **25** ($0.25) | all hotels together, because the owner pays for every tenant |

  - **Before every call**, the Function checks spend so far plus the call's worst-case cost (all input billed as cache writes, plus the full output limit) against the caps.
  - **No automatic or background AI requests.** There are no scheduled or background functions; Claude is called only when a signed-in user sends a chat message.
  - **Tests use mocked Claude servers on 127.0.0.1.** `*_API_URL` overrides are ignored unless they point at a loopback address.
- **Known limit:** simultaneous requests can each pass the pre-call check, so a cap can be overshot by at most one call per concurrent request. As an extra backstop, the owner can set a spend limit in the Anthropic Console, at no cost.
- **No paid resources:** the project stays on the free tiers of Netlify, Supabase, GitHub and Open-Meteo. Nothing is purchased or upgraded without the owner's explicit approval.

## ADR-014 — Guest personal data is hidden from housekeeping and viewer roles

- **Status:** Accepted on 2026-12-14. Decided by the owner, who answered "no" to "Should housekeeping and view-only staff be able to see guest personal details?"
- **Decision:** Only `owner`, `manager`, `front_desk` and `accountant` can read guest PII: name, email, phone, notes, and the guest link on reservations. `housekeeping` and `viewer` see room and stay data without guest identity.
- **Enforcement:** In the database, through RLS and column privileges or views, never only in the UI. Implemented in Phase 4.

## ADR-015 — Recording AI usage without a service key

- **Status:** Superseded by ADR-016 (2026-12-14), after Vera's finding M2 showed that any member could add fake spend.
- **Context:** ADR-011 forbids a service-role key, so Netlify Functions act as the user. `private.record_ai_usage` therefore needs a caller the user's JWT can reach.
- **Decision:**
  - Add a `public.record_ai_usage(...)` invoker wrapper that validates its input. Token counts and cost must be at or above 0, the kind must be `hotel` or `dev`, the caller must be a member of the organization (or super_admin for `dev`), and the user is always `auth.uid()`.
  - The Function checks the budget before each Claude call and records usage after it.
- **Consequences:** A user calling the RPC directly can only add usage, which reduces their own organization's budget. They cannot lower recorded spend: rows are insert-only and negative values are rejected. The Development Agent Console records dev usage once, in `ai_usage` (`agent_kind='dev'`).

## ADR-016 — Server-signed AI usage records

- **Status:** Accepted (owner decision, 2026-12-14). Closes Vera M2; supersedes ADR-015.
- **Context:** With ADR-015, any member could call the usage RPC directly and use up their organization's daily AI budget. ADR-011 still forbids a service-role key.
- **Decision:**
  - The Netlify Functions sign every usage record with HMAC-SHA256, using `AI_USAGE_SIGNING_SECRET` (at least 32 characters, set in the Netlify UI). The database keeps the same value encrypted in **Supabase Vault**, under the name `ai_usage_signing_secret`. The owner stores it once with `supabase/manual/set-ai-usage-signing-secret.sql`.
  - **Reserve, then settle (revised after Vera's second review, F2/F4).** Every Claude call is preceded by `public.reserve_ai_usage(payload, signature)`. The payload is signed by the server and carries the worst possible cost of the call and the caps (hotel: the organization's and the platform-wide cap; dev: the dev cap). Under one lock per agent kind, the database:
    - checks the signature;
    - checks that the payload's user is the caller (`auth.uid()`);
    - checks that the payload was issued within the last 5 minutes and its nonce has never been used;
    - checks the per-call bounds and membership (or super_admin for development usage);
    - refuses the 61st reservation per user in 10 minutes;
    - refuses when spend today, including other calls still in flight, plus the worst case would pass a cap;
    - otherwise inserts an open row holding the worst case.

    After the call, `public.settle_ai_usage(payload, signature)` replaces the worst case with the real usage, once, and only for the caller's own reservation.
  - The unsigned recorders (`record_ai_usage`, `record_dev_ai_usage`) and the unsigned platform-spend query were dropped.
  - Every check fails closed:
    - if either copy of the secret is missing, nothing can be reserved and no Claude call is made;
    - if a reservation is refused, no Claude call is made;
    - if a settlement fails, the worst case stays counted (over-counting, never losing spend) and the tool loop stops.
- **Consequences:**
  - Browsers never see the secret, so members cannot forge or replay usage.
  - The secret exists in two places (Netlify and Vault); rotating it means updating both.
  - The caps are enforced atomically in the database, so simultaneous requests cannot overshoot together. A single call can still cost more than its reservation when the 3-characters-per-token estimate is too low (for example CJK text, F5); the real cost is what gets settled and counted.
  - Migration `20261219000001`; tests `supabase/tests/15_signed_ai_usage.sql`, `netlify/lib/aiGate.test.ts` and the hotel/console unit tests.

## ADR-017 — Phase 10 scope: free in-app operations expansion

- **Status:** Accepted (owner decision, 2026-12-14). Proposed by Rowan. Vera reviews the roles, RLS and agent tool grants; Quinn reviews the tests.
- **Amended after implementation (2026-12-14, Rowan):** this ADR was drafted while Ellis was still writing the Phase 10 migration. Points 1, 3, 4 and 6 now describe what was built in `supabase/migrations/20261220000001_operations_expansion.sql` and documented in [DATABASE.md](DATABASE.md), "Operations expansion". Where the draft and the migration differed, the migration wins. The main changes were: work-order statuses; movement reasons and the negative-stock rule; the forecast formula (a pickup-average model replaced the draft's weighted history blend); the role matrix; shifts stored as local wall-clock times with soft cancel; and the definer-backed read RPCs. The full API contract is in DATABASE.md, which takes precedence for details.
- **Context:**
  - The roadmap scopes Phase 10 as "payments, forecasting, inventory, maintenance, staff, analytics, subscriptions, channel integrations" ([ROADMAP.md](ROADMAP.md)).
  - Payments, subscriptions and channel integrations need external, mostly paid or partner-gated, accounts and new secrets (see ADR-018). ADR-013 forbids paid resources without the owner's approval.
  - Five hotel operations agents are marked "limited" because their data does not exist yet ([AI_AGENTS.md](AI_AGENTS.md)):
    - Max (`maintenance`): "no ticket table";
    - Ivo (`inventory`): "no inventory tables";
    - Sam (`staff-management`): "no staff tables";
    - Rhea (`revenue`): "KPIs and suggestions; cannot change rates";
    - Ada (`analytics`): "predefined tools only".
- **Decision:** Phase 10 builds **only** features that run inside the existing Netlify + Supabase free-tier stack, with no new external service, no new secret and no paid resource.
  1. **The five areas:**

     | Area | Data (as built) | Purpose |
     |---|---|---|
     | Maintenance work orders | `maintenance_work_orders`: optional `room_id` (same property), title, description, category, priority, status (`open` → `in_progress` / `on_hold` → `resolved`, or `cancelled`; `resolved` and `cancelled` are terminal; transitions enforced by RPC and trigger), `reported_by`, `assigned_to` (an organization member), `resolution_note`, timestamps. No due date | Track repairs. `create_work_order` can take a room `out_of_order` in the same transaction (refused for occupied rooms). Resolving or cancelling **never** returns the room to service automatically; the RPC returns a hint instead and a person uses `update_room_status` |
     | Inventory | `inventory_items` (SKU, name, unit, category, `reorder_level`, `par_level`, `active`) + `inventory_movements`, an **append-only stock ledger** | Stock on hand, below-reorder flag, quantity to par, movement history |
     | Staff shifts | `staff_shifts`: member `user_id`, department, `shift_date` + `starts_at`/`ends_at` as **local wall-clock `time`** in the property timezone (an end at or before the start means the shift ends the next day; at most 16 h), status `scheduled` / `cancelled` | Rosters and a staffing summary; no HR records |
     | Forecasting | no stored model; `get_occupancy_forecast` computes it on request | Occupancy and room revenue for up to 90 days (formula below) |
     | Analytics reports | no new tables; one fixed, parameterised `get_analytics_report` RPC | Occupancy, ADR, RevPAR and room revenue in total, by day, by room type and by booking source, plus bookings, cancellations, no-shows and average length of stay by arrival date |

  2. **Writes go through RPCs only.** Clients and agents have `SELECT` (RLS-scoped) on the new tables and **no** direct `INSERT`/`UPDATE`/`DELETE`. Every write is a `public` `security invoker` wrapper around a `private` `security definer` implementation (`search_path = ''`). The implementation re-checks `auth.uid()` and the membership role, validates every argument (enums, lengths, ranges, tenant match of every referenced id, and no card-number-like digit runs in free text) and writes an `audit_logs` row (ADR-011 pattern). The aggregate reads `list_inventory`, `get_staffing_summary`, `get_occupancy_forecast` and `get_analytics_report` use the same wrapper → definer pattern with an explicit role check, so callers do not need `SELECT` on every underlying table. `list_shifts` is the exception: it is plain `security invoker`, so RLS decides which shifts are returned. Every tenant row carries `organization_id` and `property_id` with the composite foreign key to `properties(id, organization_id)`.
  3. **The inventory ledger is append-only**, like `folio_entries` and `audit_logs`:
     - One row per movement: signed integer `delta` in the item's unit (non-zero, at most 1,000,000 in absolute value, never floats), reason, optional note, optional `unit_cost_minor` + the property currency, `created_by`, `created_at`, and an optional idempotency key that is unique per organization.
     - **Reasons and sign rules** (CHECK constraint and RPC): `receipt` > 0; `usage` < 0; `waste` < 0; `adjustment` and `count` are signed (`count` is the correction to a counted quantity).
     - `UPDATE`, `DELETE` and `TRUNCATE` are blocked by the shared deny-modification trigger. A mistake is fixed with a compensating movement, never by editing a row.
     - Stock on hand = `sum(delta)` per item. No cached balance is stored. The movement RPC locks the item row, so concurrent movements on one item are serialised.
     - **Negative stock:** a movement that would take stock below zero is rejected (`insufficient stock`), **except** `count` and `adjustment` entries by `owner`/`manager`. After one of those, on-hand can be negative until it is corrected.
     - A repeated idempotency key with the same item, delta and reason returns the original movement (`replayed = true`) and posts nothing. A repeated key with any other values is an error. Inactive items accept no new movements.
  4. **Forecasting is deterministic (no ML, no AI): a pickup-average model.** `get_occupancy_forecast(p_property_id, p_from, p_days)` returns one row per stay date D for 1–90 days. A night D means `check_in ≤ D < check_out`. T is today in the property's timezone, and L = D − T days.
     - `sellable_rooms` = rooms that are not `out_of_order` / `out_of_service` **right now**. The same value is used for every date, because there is no dated out-of-order calendar yet.
     - `otb_room_nights(D)` (on the books) = reservations with status `pending`, `confirmed`, `checked_in` or `checked_out` that cover night D. `otb_occupancy_pct = round(otb × 100 / sellable, 1)`, or 0.0 when nothing is sellable. `arrivals` / `departures` = those reservations with `check_in = D` / `check_out = D`.
     - `otb_revenue_minor(D)` = sum over those reservations of `total_minor / (check_out − check_in)`, integer division (the same per-night rule as `get_dashboard`).
     - **Pickup history** (stay dates D ≥ T only):
       - The comparison dates are D(k) = D − 7k for k = 1…8. A comparison date is used only if it is already past (D(k) < T) and not before the property's first booking date (the earliest `created_at` in the property timezone).
       - N(k) = the OTB-status reservations that cover night D(k) and were booked in the L days before it, meaning their booking date (`created_at` in the property timezone) is in (D(k) − L, D(k)].
       - `pickup_avg_additional` = mean of N(k), and `history_samples` = the number of comparison dates used.
     - **`pickup_estimate_room_nights(D) = min(max(sellable, otb), otb + round(pickup_avg_additional))`**. The estimate never falls below rooms already on the books, and it never exceeds the sellable rooms unless OTB already does. `pickup_estimate_occupancy_pct` is computed the same way as the OTB percentage.
     - **No history:** when no comparison date qualifies, estimate = OTB and `no_history = true`. Past stay dates (D < T) are actuals: estimate = OTB, `history_samples = 0`, `no_history = false`. For L = 0 the booking window is empty, so today's estimate equals OTB.
     - **`projected_revenue_minor(D) = otb_revenue_minor(D) + (estimate − otb) × ADR`**, all in integer minor units of the property currency. ADR = `otb_revenue_minor / otb_room_nights` (integer division) when OTB > 0. Otherwise ADR is the mean `base_rate_minor` of the property's room types, rounded.
     - The RPC returns every input (`otb_room_nights`, `pickup_avg_additional`, `history_samples`, `no_history`) next to each result, so every number can be explained. `supabase/tests/41_operations_expansion.sql` pins the formula with fixed data.
     - Limitations: cancellations have no timestamp, so N(k) counts only bookings that were not cancelled later (net pickup). The seeded demo reservations share one `created_at`, so the demo property reports `no_history = true`.
  5. **No PII in the new tables.** They hold no guest name, email, phone, address, document or payment data, and no link to `guests`. Staff appear only as `auth.users` ids of organization members. *(Amended 2026-12-14, owner decision: staff names are shown. Members of an organization read co-members' display names and roles through `list_organization_members` (migration `20261221000001`); `profiles` stay own-row only, no email is returned, sign-up fallback names equal to the email local part are hidden, and the UI shows "Name · Role".)* Free-text fields (work-order title, description and resolution note; shift note; movement note) are length-capped and reject runs of 13 or more digits (a card-number guard). The UI tells staff not to enter guest details. *(Limitation: the database cannot prove that free text is PII-free; this rule is enforced by UI guidance and review.)* Because the new tables carry no guest identity, the ADR-014 restriction does not need to grow, and the upgraded agents stay usable by non-PII roles.
  6. **Roles (existing membership roles only; no new role, no change to `organization_members`):**

     | Action | Roles (as built) |
     |---|---|
     | Read work orders (RLS) and inventory items (RLS); `list_inventory` (stock without costs); `get_staffing_summary` (aggregates only) | every member (`owner`, `manager`, `front_desk`, `housekeeping`, `accountant`, `viewer`) |
     | Create a work order | `owner`, `manager`, `front_desk`, `housekeeping`. Housekeeping **cannot** take a room out of order with it (same rule as `update_room_status`) |
     | Assign a work order | `owner`, `manager`. Eligible assignees are members with role `owner`, `manager`, `front_desk` or `housekeeping` |
     | Change a work order's status | `owner`, `manager`: any order. `front_desk`, `housekeeping`: only orders they reported or are assigned to |
     | Create or update inventory items | `owner`, `manager` |
     | Record a stock movement | `owner`, `manager`: any reason. `housekeeping`: `usage` only, without a unit cost. Everyone else: no |
     | Read the movement ledger (it carries unit costs) | `owner`, `manager`, `front_desk`, `accountant`, `viewer` (RLS). Housekeeping is excluded and reads stock through `list_inventory` |
     | Create or cancel shifts | `owner`, `manager` |
     | Read shifts (`staff_shifts` RLS / `list_shifts`) | `owner`, `manager`: all shifts of the organization. Everyone else: only their own |
     | `get_occupancy_forecast` | `owner`, `manager`, `front_desk`, `accountant`, `viewer` |
     | `get_analytics_report` | `owner`, `manager`, `accountant`, `viewer` |

     **Shifts are soft-cancelled.** `cancel_shift` sets `status = 'cancelled'` with `cancelled_at` / `cancelled_by` and keeps the row. The time slot is freed, because the overlap rule applies only to `scheduled` shifts. There is no update RPC: to change a shift, cancel it and create a new one.

     **Shift overlap** is a GiST exclusion constraint on `(property_id, user_id, tsrange(starts_local, ends_local, '[)'))` for scheduled shifts. `starts_local` / `ends_local` are generated **local wall-clock** timestamps (`shift_date + starts_at`, plus one day for overnight shifts). A `tstzrange` would need a timezone lookup, which is not immutable and so cannot be indexed. Consequences:
     - daylight-saving changeovers are ignored (a 23 h or 25 h day is treated as 24 h);
     - back-to-back shifts are allowed;
     - one member can be scheduled at the same time on two different properties.

  7. **Agent upgrades.** Max, Ivo, Sam, Rhea and Ada get tools for their area. The runtime flow does not change ([AI_AGENTS.md](AI_AGENTS.md), "Runtime design"):
     - Read tools call the read RPCs or RLS-scoped selects as the user, so the role matrix in point 6 applies to agents exactly as it applies to the UI.
     - Write tools (for example create or update a work order, record a stock movement, create a shift) **only create a proposal**. A human whose role is in the tool's `approver_roles` approves it through the approve endpoint (hash-bound, single-use, expiring), and only then does the RPC run, as the approver.
     - `organization_id` and `property_id` are injected by the server and never come from model output. Stock-movement writes should pass a key derived from the proposal as `p_idempotency_key`, so a retried approval cannot post twice *(design intent; the tool implementation is not verified here)*.
     - Rhea gets the forecast as a **read** tool and still cannot change rates. Ada gets the fixed report RPCs; there is no free-form query or SQL tool.
     - The tool catalogue validator (`scripts/validate_hotel_agents.py`) is extended so that no new tool returns guest PII and every new write tool has `approver_roles`. Exact tool names are owned by the hotel-agents implementation and reviewed by Vera.
  8. **No new background work.** Forecasts and reports are computed on request. No scheduled function and no automatic AI call is added (ADR-013).
- **Consequences:**
  - No new secret, environment variable, external host or cost. The Netlify and Supabase free-plan limits still apply (`docs/research/netlify.md`, `docs/research/supabase.md`). Ledger and shift rows are small; growth against the 500 MB database limit should be checked in Phase 8 monitoring. *(Assumption: not measured.)*
  - Most reads and writes go browser → PostgREST, under RLS or the RPC's own role check, without new Netlify Functions. The agent tools reuse the existing hotel-agent Functions.
  - More tools mean larger tool definitions and more input tokens per agent message. The ADR-013/016 caps still apply unchanged.
  - The forecast is simple and explainable. It looks only at same-weekday pickup over the last 8 weeks, so it cannot model events, longer-term seasonality or pricing effects. With little booking history it falls back to OTB (`no_history`). Its accuracy has not been validated, and the UI must label it as an estimate.
  - Shift overlap ignores daylight-saving changeovers and is not checked across properties (point 6).
  - Each upgraded agent's status changes from "limited" only after Vera's tool-grant review and Quinn's tests pass.
- **Explicitly deferred (not built in Phase 10):**
  - payments, card capture, refunds through a payment provider;
  - subscriptions / SaaS billing and plan entitlements;
  - channel manager and OTA connectivity;
  - (all three: ADR-018)
  - ML or AI forecasting, automatic or dynamic rate changes;
  - purchase orders sent to suppliers, supplier contacts, email/SMS notifications;
  - payroll, time clock, HR records, staff personal data;
  - scheduled report generation and exports to external BI tools.

## ADR-018 — Deferred commercial integrations: payments, subscriptions, channels

- **Status:** Proposed (2026-12-14). Not built. Each part needs the owner's explicit approval (accounts, costs, legal terms) and Vera's review before any work starts. Research notes and blockers: [research/commercial-expansion.md](research/commercial-expansion.md).
- **Research limits:** the vendor and standards documentation (docs.stripe.com, pcisecuritystandards.org) could not be reached from the development environment on 2026-12-14. The requirements below are **design requirements** and labelled inferences, not verified vendor facts. Every vendor-specific name below (endpoints, headers, event names, SAQ eligibility) must be verified against official docs before implementation.
- **Common rules for all three:**
  - The new secrets live only in Netlify environment variables marked "Contains secret values", set by the owner in the Netlify UI. They are never in chat, the repository, `netlify.toml` or the browser bundle (`docs/research/netlify.md` §7).
  - Inbound webhooks are untrusted input. They are verified (signature + timestamp) before anything is parsed or stored, they are idempotent, and they are audited.
  - ADR-011 holds: no Supabase service-role key. A webhook has no user JWT, so its writes need a new, narrow path (for example a server-signed payload checked in the database, as ADR-016 does for AI usage). That path needs its own ADR and Vera's review.
  - Test or sandbox mode first. Live mode only after a separate owner decision.

### Part A — Payments (guest folio payments)

- **Design:**
  - Use a **hosted** payment page or provider-hosted fields (for example Stripe Checkout or the Payment Element), so card numbers and CVV are entered on the provider's page or iframe and never reach HotelSync's browser code, Functions or database. This keeps the existing rule "never store card numbers or CVV".
  - Flow: an authorised member (`owner`, `manager`, `front_desk`, `accountant`) asks a Function to start a payment for a folio balance. The Function re-checks membership and the folio balance, creates the provider session with the amount in integer minor units and the folio id as metadata, and returns only the redirect URL.
  - The **webhook** is the only source of truth for "paid". The browser's success redirect never posts money.
  - The webhook handler verifies the provider's signature over the **raw** request body with the endpoint secret and rejects stale timestamps. It then posts a payment entry to the append-only folio ledger, idempotently, keyed by the provider's event or payment id (unique constraint). Duplicates and retries become no-ops. Refunds are new negative entries.
  - Only the provider's ids, amount, currency, status and card brand/last-4 (if the provider returns them) are stored. No PAN, no CVV, no full card data.
- **PCI scope (inference, to verify):** if all card entry happens on provider-hosted pages or provider-served iframes, a merchant may qualify for the smallest self-assessment questionnaire (SAQ A). That depends on the PCI SSC's eligibility criteria and on the hosting page's scripts. The SPA's CSP and the integrity of `index.html` become part of the assessment. **Not verified:** pcisecuritystandards.org and docs.stripe.com were unreachable.
- **Owner must approve or create:** a payment-provider account (business verification; fees per transaction, not verified), test-mode keys, and a webhook endpoint secret, all set in the Netlify UI; a decision on who the merchant of record is (each hotel versus the platform: this is a platform/marketplace question with legal and fee implications); terms and a privacy notice.
- **Security requirements:** signature verification before parsing; idempotency key unique in the database; amount and currency re-checked against the folio on the server; Functions never log card or webhook payloads in full; rate limit on starting payments; CSP updated only for the provider's hosts; Vera reviews; cross-tenant tests (a payment for org A's folio can never post to org B).
- **Minimal first slice:** test mode only, one property, "pay folio balance" through a hosted checkout redirect; webhook → idempotent folio payment entry; no refunds, no saved cards, no deposits.

### Part B — Subscriptions / SaaS billing

- **Design:**
  - A **plan per organization** (for example `free`, `pro`), held in a platform-owned table that tenants can read for their own organization but never write. Changes come only from a verified billing-provider webhook or from the super_admin through an audited RPC.
  - **Entitlements are checked server-side**, in RPCs and Functions (for example the maximum number of properties or rooms, hotel-agent access, AI cap tier). The plan is never taken from the client, from JWT `user_metadata` or from a URL parameter. The UI only reflects what the server returns.
  - A failed or cancelled subscription degrades to read-only or free limits; it never deletes tenant data.
  - The billing provider's hosted pages handle payment-method entry and invoices (same PCI reasoning as Part A).
- **Owner must approve or create:** the price list and plan limits; a billing-provider account (fees not verified); webhook secret and API key in the Netlify UI; tax/VAT handling (not researched); refund and cancellation terms.
- **Security requirements:** webhook verification and idempotency as in Part A; entitlement checks covered by tests that call RPCs directly, bypassing the UI; a super_admin plan override is audited and does **not** give access to tenant guest data (ADR-014 and the super_admin rule in [ARCHITECTURE.md](ARCHITECTURE.md) §3).
- **Minimal first slice:** a `plans` / `organization_plans` read model plus server-side enforcement of one limit (for example properties per organization), with plans assigned by the super_admin only. No provider integration yet, so it can be built for free and demonstrated.

### Part C — Channel manager / OTA connectivity

- **Design:**
  - Connect through **one channel manager** (or one OTA's connectivity API) rather than many direct OTA integrations. *(Inference: most channel managers and OTA connectivity programmes are paid or partner-gated, with certification; not verified.)*
  - **ARI push** (availability, rates, inventory) from HotelSync to the channel, computed from rooms, room types and reservations. It is batched and rate-limited, and it uses retries with back-off.
  - **Reservation pull or webhook** from the channel. Each reservation is upserted idempotently, keyed by `(channel, external_reservation_id)`, and modifications and cancellations apply in version order.
  - **Mapping tables:** HotelSync room types and rate plans ↔ channel room and rate codes, per property, edited only by `owner`/`manager`.
  - **Conflict handling:** the existing exclusion constraint on `reservations` (no overlapping active stays on the same `room_id`) remains the final guard. A channel booking is first stored without a room or against room-type inventory. If room assignment would violate the constraint, the booking is stored as a **conflict** for staff to resolve, never silently dropped or overbooked, and availability is pushed back to the channel immediately.
  - Guest PII from channels is subject to ADR-014 and stored only in `guests`. Channel payloads are untrusted input, validated and size-capped. Raw payloads are not logged.
  - Pushing and pulling would need **scheduled functions** (30 s limit, `docs/research/netlify.md` §5), which changes ADR-013's "no scheduled functions" rule for non-AI work. That needs an owner decision and a Netlify credit estimate.
- **Owner must approve or create:** a channel manager or OTA partner contract (costs and certification not verified), API credentials in the Netlify UI, the property and rate mappings, and an overbooking policy.
- **Security requirements:** signed or authenticated inbound calls; per-tenant credentials with no cross-tenant reuse; idempotent upserts; audit of every external change; an outbound host allow-list in the Functions; Vera reviews; tests for a double booking racing between a channel and the front desk.
- **Minimal first slice:** a provider-neutral **mapping table + an ARI export** (a JSON or CSV download of availability and rates per room type and date) and an idempotent **reservation import** RPC tested with fixture payloads. No live connection, so it costs nothing and can be built before choosing a provider.

- **Consequences:** none until the owner approves a part. When approved, each part gets its own ADR for the exact provider, secrets, webhook authentication path (ADR-011 constraint) and credit budget.
