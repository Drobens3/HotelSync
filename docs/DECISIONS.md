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
