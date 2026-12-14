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

- **Status:** Accepted (owner decision, 2026-12-14). Proposed by Rowan; data-layer details follow Ellis's Phase 10 migration, which was being written in parallel when this ADR was drafted. Vera reviews the roles, RLS and agent tool grants; Quinn reviews the tests.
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

     | Area | Data (names follow Ellis's migration) | Purpose |
     |---|---|---|
     | Maintenance work orders | work-order table: room or area, category, priority, status (`open` → `in_progress` → `on_hold` → `completed` / `cancelled`), assignee (a member's `user_id`), due date, timestamps | Track repairs. An `out_of_order` room can link to its work order |
     | Inventory | item catalogue (SKU, name, unit, par level, reorder point) + **append-only stock ledger** | Stock on hand, low-stock list, consumption history |
     | Staff shifts | shifts: member `user_id`, department, `starts_at`/`ends_at` (UTC `timestamptz`), status | Rosters and workload; no HR records |
     | Forecasting | no stored model; computed on read by a `security invoker` RPC | Occupancy and room revenue for the next days (formula below) |
     | Analytics reports | no new tables; fixed, parameterised, `security invoker` report RPCs | Occupancy, ADR, RevPAR, room revenue, housekeeping and maintenance throughput, inventory consumption by period |

  2. **Writes go through RPCs only.** Clients and agents have `SELECT` (RLS-scoped) on the new tables and **no** direct `INSERT`/`UPDATE`/`DELETE`. Every write is a `public` `security invoker` wrapper around a `private` `security definer` implementation that re-checks `auth.uid()` and the membership role, validates every argument (enums, lengths, ranges, tenant match of every referenced id) and writes an `audit_logs` row (ADR-011 pattern). Every tenant row carries `organization_id` and `property_id` with the composite foreign key to `properties(id, organization_id)`.
  3. **The inventory ledger is append-only**, like `folio_entries` and `audit_logs`:
     - One row per movement: signed integer quantity in the item's base unit (pieces, ml, g; never floats), reason (`receipt`, `issue`, `adjustment`, `waste`, `count_correction`), optional unit cost in integer minor units + currency, actor, `created_at`, and a unique idempotency key.
     - `UPDATE` and `DELETE` are blocked by the shared append-only trigger. A mistake is fixed with a compensating movement, never by editing a row.
     - Stock on hand = `sum(quantity)` per item. If a cached balance is kept, only the movement RPC changes it, in the same transaction, under a row lock on the item. A movement that would make stock negative is rejected unless it is an explicit `count_correction` by `owner`/`manager`.
  4. **Forecasting is deterministic (no ML, no AI).** For property *p* and each stay date *d* in a horizon of at most 90 days from the property's business date *t* (stay dates are dates in the property's timezone), with lead time `L = d − t`:
     - `sellable(d)` = total rooms − rooms currently `out_of_order` or `out_of_service`. *(Assumption: today's room status is used for every future date, because there is no dated out-of-order calendar yet.)*
     - `on_books(d)` = number of reservations with status `confirmed` or `checked_in` and `check_in ≤ d < check_out`.
     - `hist(d)` = the integer average (rounded half up) of the occupied rooms on the 4 previous same-weekday dates `d − 7k` that are before *t*, for k = 1…4. A night counts as occupied when a reservation with status `checked_in` or `checked_out` covers it. If none of those dates are before *t*, use the 4 most recent same-weekday dates before *t*. If there is no history, `hist(d) = on_books(d)`.
     - `w = clamp((28 − L) / 28, 0, 1)`: near dates trust the reservations on the books, far dates lean on history.
     - **`forecast_rooms(d) = clamp(max(on_books(d), round_half_up(w·on_books(d) + (1 − w)·hist(d))), 0, sellable(d))`**. The forecast never falls below rooms already sold.
     - `occupancy_pct(d) = forecast_rooms(d) / sellable(d)` (0 when `sellable = 0`).
     - `on_books_revenue_minor(d)` = sum over on-books reservations of `total_minor / nights` (integer division, the same rule as `get_dashboard`).
     - `ref_adr_minor(d)` = `on_books_revenue_minor(d) / on_books(d)` if `on_books(d) > 0`, otherwise the trailing 28-day actual ADR before *t*, otherwise the property's average room-type `base_rate_minor`.
     - **`forecast_revenue_minor(d) = on_books_revenue_minor(d) + (forecast_rooms(d) − on_books(d)) · ref_adr_minor(d)`**, all integer minor units in the property currency.
     - The RPC returns the inputs (`on_books`, `hist`, `w`, `ref_adr_minor`) with each result, so every number can be explained, and the tests pin the formula with fixed data.
  5. **No PII in the new tables.** They hold no guest name, email, phone, address, document or payment data, and no link to `guests`. Staff appear only as `auth.users` ids of organization members; display names come from `profiles`. Free-text fields (work-order description, shift note, movement note) are length-capped, and the UI tells staff not to enter guest details. *(Limitation: the database cannot prove that free text is PII-free; this rule is enforced by UI guidance and review.)* Because the new tables carry no guest identity, the ADR-014 restriction does not need to grow, and the upgraded agents stay usable by non-PII roles.
  6. **Roles (existing membership roles only; no new role, no change to `organization_members`):**

     | Action | Roles |
     |---|---|
     | Read work orders, items, stock, shifts, forecasts, reports | every member of the organization (`viewer` included) |
     | Create a work order | `owner`, `manager`, `front_desk`, `housekeeping` |
     | Assign, update or complete a work order | `owner`, `manager`, `housekeeping` (an assignee may move their own work order forward) |
     | Manage the item catalogue (create, par level, reorder point) | `owner`, `manager` |
     | Record a stock movement (`receipt`, `issue`, `waste`) | `owner`, `manager`, `housekeeping`, `accountant` |
     | `adjustment` / `count_correction` | `owner`, `manager` |
     | Create, change or cancel shifts | `owner`, `manager` |
     | Read unit costs and inventory value | `owner`, `manager`, `accountant` *(proposal for Vera; may be a column privilege or a view)* |

  7. **Agent upgrades.** Max, Ivo, Sam, Rhea and Ada get tools for their area. The runtime flow does not change ([AI_AGENTS.md](AI_AGENTS.md), "Runtime design"):
     - Read tools call the RLS-scoped read RPCs as the user.
     - Write tools (for example create or update a work order, record a stock movement, create a shift) **only create a proposal**. A human whose role is in the tool's `approver_roles` approves it through the approve endpoint (hash-bound, single-use, expiring), and only then does the RPC run, as the approver.
     - `organization_id` and `property_id` are injected by the server and never come from model output; stock-movement idempotency keys are the proposal id.
     - Rhea gets the forecast as a **read** tool and still cannot change rates. Ada gets the fixed report RPCs; there is no free-form query or SQL tool.
     - The tool catalogue validator (`scripts/validate_hotel_agents.py`) is extended so that no new tool returns guest PII and every new write tool has `approver_roles`. Exact tool names are owned by the hotel-agents implementation and reviewed by Vera.
  8. **No new background work.** Forecasts and reports are computed on request. No scheduled function and no automatic AI call is added (ADR-013).
- **Consequences:**
  - No new secret, environment variable, external host or cost. The Netlify and Supabase free-plan limits still apply (`docs/research/netlify.md`, `docs/research/supabase.md`). Ledger and shift rows are small; growth against the 500 MB database limit should be checked in Phase 8 monitoring. *(Assumption: not measured.)*
  - Most reads and writes go browser → PostgREST RPC under RLS, without new Netlify Functions; the agent tools reuse the existing hotel-agent Functions.
  - More tools mean larger tool definitions and more input tokens per agent message. The ADR-013/016 caps still apply unchanged.
  - The forecast is simple and explainable but cannot model events, seasonality beyond weekday, or pricing effects. Its accuracy is not validated, and the UI must label it as an estimate.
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
