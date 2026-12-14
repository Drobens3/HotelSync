# HotelSync Progress Log

This file holds the report for each phase. Commit hashes are recorded only after GitHub confirms the push. Statements about tests describe runs that actually happened.

---

## Timeline note (honest history)

- **Phase 0 (before the requirements changed).** Under the original brief, a working prototype was built: a FastAPI + PostgreSQL backend with RLS, Argon2/JWT auth, RBAC, a dashboard and a hotel-agent registry, plus a Next.js frontend. These are commits `5db9b69`, `424d6d4` and `752c304`.
- **Order of work vs. the assignment.** The updated assignment requires research and the agent team *before* application code. Phase 0 code therefore predates the formal agent team. It is preserved, not deleted (ADR-001), and is reviewed in `research/00-existing-repository-review.md`.
- **Project subagents.** The 15 project subagents in `.claude/agents/` were created in this session. Claude Code loads project subagents when a session starts, so they could not be invoked as subagents in the session that created them. They will be used from the interview session onwards.

---

## Phase 1 — Research and existing repository review

**Status:** complete · **Date:** 2026-12-14

### Completed
- Reviewed the existing repository: inventory, gap analysis against the new requirements, and what to preserve.
- Researched official documentation for 10 topics, each with sources, retrieval date, findings, guidance, limitations and research blockers.
- Made live, verified calls to the Open-Meteo API: forecast (HTTP 200) and validation errors (HTTP 400).
- Recorded decisions ADR-001 to ADR-009 in `DECISIONS.md`.

### Files
- `docs/research/00-existing-repository-review.md`
- `docs/research/{claude-code,claude-api,open-meteo,netlify,supabase,github-rest-api,pwa,apple-hig,owasp-security,playwright}.md`
- `docs/DECISIONS.md`

### Agents and parallel execution
| Wave | Work | Executed by | Parallel |
|---|---|---|---|
| 1 | Repository review | Main session (acting as Kai/Rowan) | — |
| 2 | Netlify, Supabase, GitHub REST, Open-Meteo, PWA, OWASP, Playwright research | 7 general-purpose research subagents | **Yes, 7 in parallel** |
| 2 | Claude Code, Claude API, Apple HIG research | web-fetch subagents, plus the main session for the Apple HIG JSON | Yes, in parallel with the above |
| 3 | Consolidation into docs and ADRs | Main session | — |

These were built-in Claude Code subagent types, briefed per topic. The project's named agents did not exist yet; each research doc names the agent that owns its findings.

### Handoffs
- Open-Meteo findings go to Miles (api-integration-engineer).
- Netlify limits and credit budget go to Rowan and Finn (ADR-003, ADR-006).
- Supabase auth/RLS goes to Sage and Ellis.
- GitHub Git Data API goes to Nova and Vera (ADR-005).
- Contrast findings go to Sable.

### Peer review
- No formal agent peer review was possible in Phase 1, because the project agents were not yet loadable.
- The main session cross-checked the subagent reports against fetched sources.
- Unverifiable claims were recorded as research blockers rather than findings.

### Tests
- Phase 0 sanity checks, run before the changes:
  - backend `pytest`: 54 passed;
  - `ruff`: clean;
  - frontend `vitest`: 3 passed.
- The production `next build` was not completed, because it was interrupted, so it is **unverified**.

### Research blockers
- Some OWASP Top 10 / API Security detail pages redirect to hosts this environment blocks.
- `open-api.netlify.com` is blocked.
- MDN browser-compatibility tables could not be read.
- Partial reads are marked in each doc.

---

## Phase 2 — Development agent team

**Status:** complete · **Date:** 2026-12-14

### Completed
- 15 development agents in `.claude/agents/`, each with a name, personality, model, tools, skills, restrictions, collaboration rules and reporting duties. Only the orchestrator (Kai) may delegate. The security engineer (Vera) is read-only.
- 24 shared skills in `.claude/skills/<name>/SKILL.md`. Every skill is used by at least one agent.
- 15 knowledge folders (`knowledge/<agent-id>/`), each with 2 research notes and 2–3 worked examples, for 36 examples in total.
- Roster, agent brains, generated skills matrix, environment guide, interview prompts and demonstration checklist.
- Validation scripts in `scripts/`.
- `.env.example` with placeholders only.
- `CLAUDE.md` and `README.md`.

### Model distribution
- Opus: 5 (Kai, Atlas, Rowan, Vera, Nova)
- Sonnet: 9
- Haiku: 1 (Echo)

See `agent-brains.md`.

### Worked examples (real execution)
- **Runner:** `python3 scripts/run_knowledge_examples.py` executes each example and writes its actual output, exit code and PASSED/FAILED into the example's `README.md`.
- **Non-executable examples:** doc-mode examples (diagrams, checklists, templates) are marked "not executable" and are never reported as passed.
- **Final result:** recorded in the table below after the final run.

| Run | Result |
|---|---|
| First full run | 28 passed, 3 failed, 5 not executable. Failures: two Open-Meteo network timeouts in this container, and the link check run before all docs existed. |
| Final run (2026-12-14) | **31 passed, 0 failed, 5 not executable** (doc examples). The Open-Meteo examples passed on retry. Per-example output is in each `knowledge/*/examples/*/README.md`. |

### Agents involved
- **Main session:** generated the agent definitions, skills and knowledge with scripted generators, acting in the roles of Atlas (agent-builder) and Kai (orchestrator).
- **Examples:** the main session wrote and ran each example in that agent's domain.
- **Project subagents:** not invoked (see the timeline note).

### Peer review
- **Automated structural review** by `validate_agents.py`, `build_skills_matrix.py --check`, `validate_docs.py` and `check_required_files.py`.
- **Security checks:**
  - repository secret scan;
  - no `.env` files committed;
  - the secret-scan fixture with key-shaped strings is generated at runtime, never committed.
- **Pending:** human review in the interview session.

### Validation results (final, 2026-12-14)
- `validate_agents.py`: OK, all checks passed (15 agents, 24 skills, 15 knowledge folders).
- `build_skills_matrix.py --check`: matrix up to date.
- `validate_docs.py`: 148 Markdown files, 0 broken internal links.
- `check_required_files.py`: 44/44 required paths present. Later-phase docs are listed as planned.

### Known limitations
- WebKit is not installed in this container, so mobile emulation used Chromium with Pixel/iPhone viewports. Real Safari/iOS checks are owner tasks.
- Open-Meteo calls from this container sometimes time out through the proxy. The live examples are retried, and any failure is recorded as such.
- Claude API and GitHub examples are **mocked or not sent**: no API keys exist in this environment, by design.

### Deployment
None yet; Netlify is connected in Phase 3.

### Required owner actions
1. Start a new Claude Code session on this branch and run the interviews in `INTERVIEWS.md`, taking screenshots.
2. Decide on ADR-002 (Vite SPA vs. Next.js), whether and when to merge to `main`, and AI spend caps.
3. Explicitly authorize Phase 3.

### Next phase
Phase 3 — application foundation, after authorization.

---

## Phase 3 — Application foundation

**Status:** complete (local), not deployed · **Date:** 2026-12-14 · **Authorized by the owner:** "go ahead with phase 3"

### Completed
- **ADR-002 accepted:** a Vite + React + TypeScript SPA at the repository root. The Phase 0 `frontend/` and `backend/` are kept as reference.
- **Local Supabase stack** (ADR-010) for real auth and RLS testing: Postgres 17, GoTrue Auth, PostgREST, Kong and Mailpit.
- **Database:** 6 migrations.
  - Profiles with a signup trigger and column-level grants.
  - Organizations, memberships, properties, room types, rooms, guests and reservations, with a double-booking exclusion constraint.
  - Append-only audit logs.
  - RLS on every table, plus composite tenant foreign keys.
  - `create_organization`, which seeds the fictional demo hotel per tenant (ADR-012).
  - `get_dashboard`.
  - Security-review fixes.
- **Super administrator:** `supabase/manual/promote-super-admin.sql` is the only way to create one.
- **Netlify:**
  - `netlify.toml` with the SPA rewrite and security headers (CSP without `unsafe-inline`).
  - A JWT guard using `getClaims`.
  - `/api/health` and `/api/me`, which act as the user under RLS. No service-role key is used anywhere (ADR-011).
- **SPA:** landing, sign-up with email confirmation, login, Google button, password reset, auth callback, onboarding, dashboard KPIs, rooms, settings, admin and 404 pages. The shell follows Apple HIG, with Liquid Glass on navigation only, light/dark mode, a mobile tab bar, and text contrast of at least 4.5:1.
- **Docs:** ARCHITECTURE, DATABASE, API, SECURITY, DEPLOYMENT, and ADR-010 to ADR-013.

### Agents, waves and handoffs
These were real project subagents from `.claude/agents/`, loaded in this session.

| Wave | Agents (parallel) | Work | Handoff |
|---|---|---|---|
| 0 | Kai (main session, also acting as Rowan) | Scaffold, local Supabase stack, `ARCHITECTURE.md` contract | Contract → Ellis, Alex, Finn |
| 1 | **Ellis** (database-engineer), **Alex** (full-stack-engineer, applying Sable/Wren skills), **Finn** (netlify-engineer) — *in parallel* | DB/RLS/RPCs/SQL tests · SPA · Netlify config/functions | Alex's interface needs → Ellis (all confirmed); Finn's CSP constraint → Alex |
| 2 | **Quinn** (qa-engineer), **Vera** (security-engineer) — *in parallel* | Real-stack e2e suite · security review | Findings → Ellis (DB), Alex (SPA), Kai (docs/config) |
| 3 | **Ellis**, **Alex** — *in parallel* | Security fixes and accessibility fixes | → Vera re-review |
| 4 | **Vera** re-review, while Kai ran the full test suite | Verify the fixes | Verdict: GO |

The first wave-1 launch failed on an API usage limit before any files were written. It was relaunched after the limit reset. Sable, Wren and Echo did not run as separate agents in Phase 3. Alex applied their skills, and Quinn's axe tests checked the accessibility result.

### Peer reviews
- **Vera, first review:** approved with conditions. There were 0 critical and 0 high findings, 3 medium, and 5 low or informational (details in [SECURITY.md](SECURITY.md)).
- **Vera, re-review:** **GO**. 6 of 8 findings are resolved. #1 is partly resolved: a client still sets `total_minor` on insert, which moves to Phase 4. #3 and #8 are owner actions for the hosted project.
- **Quinn:** found 2 serious axe violations on the login and sign-up pages (both fixed) and a test-ordering issue in the DB tests (fixed).
- **Finn's live test:** found a bug where a tampered token returned 500 instead of 401 (fixed).

### Tests (final run by Kai, 2026-12-14, after all fixes)
| Suite | Command | Result |
|---|---|---|
| SQL security tests (real local Postgres + RLS) | `npx supabase db reset && bash supabase/tests/run.sh` | **7/7 files, 178 checks passed** |
| Unit tests (Supabase mocked at module boundary) | `npx vitest run` | **86 passed** (9 files) |
| Type check | `npm run typecheck` | clean |
| Production build | `npm run build` | built (warning: one 530 kB chunk; code splitting later) |
| End-to-end, real local stack (Chromium desktop + Pixel 7 emulation) | `npx playwright test --trace off` | **29 passed, 1 skipped** |
| Live function test | `node --experimental-strip-types --env-file=.env.local netlify/tests/live-me.mts` | **LIVE TEST PASSED** |
| Agent team / docs validators | `validate_agents.py`, `build_skills_matrix.py --check`, `validate_docs.py` | all OK; 0 broken links |
| Secret scan | `secret_scan.py` | 0 findings |

**Skipped test:** the redirect to Google. The local GoTrue cannot fetch Google's discovery document through the sandbox proxy (x509 error), so only the request shape from the SPA is tested. Real Google login needs the owner's Google Cloud credentials.

### Commits
These are on `claude/wizardly-newton-irlke2`; GitHub confirmed each push.
- `c448f46` scaffold and contract
- `270b1f3` Netlify
- `73d34be` SPA
- `7218d4d` WIP DB
- `60c05f3` verified DB
- `5df6ed2` review follow-ups
- `3a60e74` e2e suite
- `0fe7427` SPA fixes
- `3e1acab` WIP DB fixes
- the final Phase 3 commit, which carries these docs

The two WIP commits were made because a repository hook requires uncommitted work to be pushed. The commits after each one record the verified state.

### Deployment
**None.** No Netlify site and no hosted Supabase project are connected; both need the owner's accounts. The steps are in [DEPLOYMENT.md](DEPLOYMENT.md).

### Known limitations
- WebKit/Safari has not been tested.
- The PWA and service worker are Phase 7.
- Rooms are read-only.
- Reservation workflows, folios and housekeeping are Phase 4.
- `total_minor` is client-supplied on insert until the Phase 4 pricing RPC.
- Every organization member can read guest PII; the owner should confirm this.
- The JS bundle is not code-split.

### Required owner actions
1. **Interviews:** run them in `docs/INTERVIEWS.md` and save the screenshots. They are still needed for the assignment evidence.
2. **Hosted Supabase project:**
   - create the project;
   - run `npx supabase link` and `npx supabase db push`;
   - set the Auth URLs;
   - apply the auth hardening (DEPLOYMENT.md §4);
   - configure Google if you want it.
3. **Netlify:**
   - connect the repository;
   - set the 4 Phase 3 environment variables in the Netlify UI;
   - choose the production branch. Merging to `main` (ADR-008) needs your authorization.
4. **Confirm or adjust:**
   - the AI spend caps (ADR-013) before Phase 5;
   - whether housekeeping and viewer roles may read guest PII.

### Next phase
Phase 4, core hotel management:
- reservations, check-in and check-out workflows with an audited pricing RPC;
- the folio ledger;
- housekeeping;
- the Open-Meteo integration.

---

## Phases 4–7 — Core hotel management, hotel operations agents, Development Agent Console, PWA and public pages

**Status:** complete (local), not deployed · **Date:** 2026-12-14 · **Authorized by the owner:** "continue with next phase and try to make it quick while meeting all the requests"

The owner asked for speed, so Kai ran Phases 4–7 as one programme. Their work was largely independent: database, weather, PWA, agent definitions and console.

### Completed
- **Phase 4: core hotel management**
  - **Guest PII lockdown (ADR-014, the owner's answer "no").** Housekeeping and viewer roles cannot read guests or reservation guest data. They see rooms through the `room_stays` view, which has no names or contact details.
  - **Workflow RPCs with server-side pricing.** Totals are computed by the server; clients lost INSERT/UPDATE on `reservations`.
    - `search_availability`, `create_reservation`, `cancel_reservation`, `assign_room`.
    - `check_in`, which posts the nightly charges and opens the folio.
    - `check_out`, which requires a zero balance.
    - `mark_no_show`.
  - **Append-only folio ledger:** `get_folio`, `post_charge`, `record_payment`, `record_refund`, `adjust_folio`. Money is in integer minor units. Runs of 13 or more digits are refused, so card numbers cannot be stored. *(Phase 10: the RPC check was strengthened to catch other separators and CVV patterns; see the Phase 10 report.)*
  - **Housekeeping:** room status changes and cleaning tasks (create/start/complete). Check-out creates a cleaning task.
  - **Screens:** Front Desk (arrivals, in-house, departures), Reservations (list/search, new reservation through an availability search, detail with actions and folio), Guests, Housekeeping, and Rooms with status control. Each screen is guarded by role.
  - **Open-Meteo:** `GET /api/weather?property_id=`, called server-side with caching, validation and timeouts. The dashboard Weather card carries the "Weather data by Open-Meteo.com" attribution.
- **Phase 5: hotel operations agents (Team B)**
  - **15 agents:** registry, prompts and knowledge, plus a 21-tool catalog, each tool with JSON schemas and a role list. Morgan is the Management agent, renamed from "Atlas" to avoid clashing with Team A.
  - **Runtime:**
    - `GET /api/hotel-agents`, `POST /api/hotel-agents/chat`, and proposals list/approve/reject.
    - Claude is called server-side only.
    - Tools are filtered by role, and arguments are re-validated on the server.
    - Organization, property and user context is injected by the server and never taken from model output.
    - Guest text is wrapped as untrusted data.
  - **Write tools only create proposals.** A human approves by the exact argument hash; the approval is single-use, expires and is consumed atomically in SQL. The action then runs as the approving user under RLS.
  - **Spend:** a daily budget (ADR-013), with usage recorded once (ADR-015).
  - **UI:** `/hotel-agents`.
- **Phase 6: Development Agent Console (`/agents`, super_admin only)**
  - The agent registry is generated from `.claude/agents/`, and each agent's chat loads its knowledge and skills.
  - Agents return structured proposals, shown as diff previews against the GitHub base.
  - **Approval:** the path allow-list is enforced on the server and the forbidden paths match CLAUDE.md. Approval is hash-bound, single-use and expiring.
  - **Commit:** an atomic GitHub Git Data API commit with a fast-forward-only ref update. Netlify deploy status is shown when it is configured.
  - The console never uses a service-role key. See [AGENT_CONSOLE.md](AGENT_CONSOLE.md).
- **Phase 7: PWA and public pages**
  - Manifest, icons and a service worker. The worker caches the app shell and hashed assets, never `/api/*`, Supabase or authorized requests, and clears its caches on sign-out.
  - Offline fallback page, offline banner and an update toast.
  - Public **How It Works** and **Resources** pages.

### Agents, waves and handoffs
These were real project subagents.

| Wave | Agents (parallel) | Work | Handoff |
|---|---|---|---|
| 0 | **Rowan, Miles, Vera, Pip, Ellis** (interviews, in parallel) | Answers to the owner's interview prompts, saved in `docs/evidence/interviews/` | Ellis's and Vera's PII answers → ADR-014 (the owner said "no") |
| 1 | **Ellis**, **Miles**, **Pip**, **Atlas**, **Nova**, all *in parallel* | DB workflows, folios, PII lockdown · Open-Meteo · PWA and public pages · hotel agent definitions and validator · Development Agent Console | Ellis's RPC signatures → Atlas (`rpc_args` checked by the validator) and → Alex; ADR-015 `record_ai_usage` → Nova and the runtime |
| 2 | **Alex** (Phase 4 UI) and a second **full-stack-engineer** (hotel agent runtime), *in parallel* | Screens · runtime, migration and SQL test | Both hit the 5-hour subagent usage limit before finishing |
| 3 | Kai (main session) | Saved the partial work as labelled WIP commits, verified it, fixed 5 failing runtime unit tests (two handler bugs), and wrote the `/hotel-agents` UI, its tests and the live integration script | → Vera review |
| 4 | **Vera** (security review of Phases 4–7) | See *Peer reviews* | |

Usage-limit interruptions happened twice. The work in progress at those points was committed as **WIP** (`05c3449`, `d5bf508`, `b6255c0`, `0bd18f9`, `b3c1162`), because a repository hook requires pushed work. The verified state is in the commits that follow.

### Peer reviews
- **Vera (Phases 4–7): GO with conditions.** 0 critical, 0 high, 5 medium, 8 low/info ([SECURITY.md](SECURITY.md)).
  - **Fixed by Kai:** M1 (identical money proposals), M3 (audit log hidden from housekeeping/viewer), L1 (PII flag), L2 (inspect task), L8 (commit title).
  - **Mitigated:** M2 (bounds and a rate limit on usage recording).
  - **Owner decisions:** the full M2 fix, M4 and M5.
  - **Also found by Vera:** SQL test 13 counted guests across the whole table, so it failed when other test runs left data behind. It now counts only its own organization.
- **Validators:** `validate_hotel_agents.py` checks every tool's `rpc_args` against the SQL function signatures. The console's path allow-list is unit-tested with the forbidden categories from CLAUDE.md: workflows, auth, the allow-list itself and others.
- **Corrections Kai made to agent work:**
  - ADR-004 script and path names.
  - ADR-015 recorded usage twice.
  - The Management persona name clash.
  - Proposal-action DB errors returned a 500 instead of a typed error.
  - Expired proposals were still offered for approval.

### Tests (run by Kai, 2026-12-14, after all fixes)
| Suite | Command | Result |
|---|---|---|
| SQL tests (real local Postgres + RLS) | `npx supabase db reset && bash supabase/tests/run.sh` | **16/16 files passed** (665 checks; files 08–14, 21 and 31 are new) |
| Unit and component tests (API/Supabase mocked) | `npx vitest run` | **297 passed** (21 files) |
| Type check / build | `npm run typecheck` · `npm run build` | clean · built |
| End-to-end, real local stack (Chromium desktop + Pixel 7) | `npx playwright test --trace off` | **40 passed, 1 skipped** (Google redirect, as before; includes axe checks of the public How It Works and Resources pages). Includes `operations.spec.ts`: reservation → assign → check-in → folio → refused card number → payment → check-out → housekeeping role without guest access |
| PWA, real Chromium (desktop + Pixel 7) | `npx playwright test -c playwright.pwa.config.ts --trace off` | **14 passed**. One assertion was fixed: it flagged the hashed `vendor-supabase-*.js` library chunk as a "Supabase" response |
| Hotel agents, live (real local Supabase, **mocked Claude**) | `node --experimental-strip-types --env-file=.env.local netlify/tests/live-hotel-agents.mts` | **18/18 PASS**: role-filtered list; two identical approved charges give 2 ledger entries (M1); housekeeping refused the billing agent before any Claude call; injected tool not offered and no proposal; wrong hash and replay refused (409); approval executes; non-member gets 404 |
| Dev console, live (real local Supabase, **mocked Claude + GitHub**) | `…/live-dev-console.mts` | **PASSED** |
| Weather, live (**real Open-Meteo**) | `NODE_USE_ENV_PROXY=1 node --experimental-strip-types netlify/tests/live-weather.mts`, `live-weather-e2e.mts` | **PASSED** |
| `/api/me`, live | `live-me.mts` | **PASSED** |
| Validators | agents, skills matrix, docs, required files, hotel agents | all OK; 0 broken links |
| Secret scan | `secret_scan.py` | 0 findings |

**Not tested:**
- No real Claude API call was made, because no `ANTHROPIC_API_KEY` exists in this environment. Claude was mocked in every test, and each one says so.
- No real GitHub commit from the console; GitHub was mocked.
- No hosted deployment.
- WebKit/Safari.

### Commits
These are on `claude/wizardly-newton-irlke2`; GitHub confirmed each push.
- `c6f7c67` interviews
- `fddeddf` hotel agent definitions
- `6599dd1` Phase 4 database
- `a4bd576` Development Agent Console
- `19829ec` Hotel Agents UI and fixes
- the WIP commits listed above
- the commit carrying this report

### Deployment
**None.** It needs the owner's Netlify and Supabase accounts; see [DEPLOYMENT.md](DEPLOYMENT.md).

### Known limitations
- AI features show a clear "not configured" state until the owner sets `ANTHROPIC_API_KEY` in Netlify.
- The console commit flow needs a fine-grained `GITHUB_TOKEN`.
- Hotel-agent conversations are kept per session in the UI; there is no history browser yet.
- `adjust_folio` is not an agent tool; adjustments stay a human decision in the UI (Ellis's stricter reading).
- There are no real-device PWA install tests (iPhone/Android); Chromium installability is tested.

### Required owner actions
1. Capture the interview screenshots (`docs/INTERVIEWS.md`).
2. Hosted Supabase and Netlify setup ([DEPLOYMENT.md](DEPLOYMENT.md)):
   - set `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`/`REPO`/`BRANCH` and, optionally, the Netlify deploy-status variables in the **Netlify UI**. Never paste them into chat;
   - run the super-admin promotion once.
3. ~~Confirm the AI daily caps~~: **decided** in Phase 8. The owner chose US$0.50/day for development agents and US$0.25/day for hotel agents, with live AI off by default (ADR-013).
4. ~~Authorize merging into `main`~~: **done.** The owner said "yes merge to main", and `main` was fast-forwarded to `b4f275e`, confirmed by GitHub. Netlify production deploys can now follow `main` once the site is connected.

### Next phase
- **Phase 8:** hosted deployment and verification. This is blocked on the owner's accounts.
- **Phase 9:** the university demonstration ([DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md)).

## Phase 8 — Cost controls, hardening and deployment preparation

**Status:** preparation complete (local); the hosted deployment waits on the owner's free Netlify/Supabase accounts · **Date:** 2026-12-14 · **Authorized by the owner:** decisions 1–3 of 2026-12-14 ("server-signed usage records…", "$0.50 development / $0.25 hotel daily caps, live API spending disabled by default, no automatic background AI requests, mocked API responses during testing", "keep .tsx, .md and .json files available for modification, with strict path restrictions, security validation, diff previews and mandatory human approval"; free tiers only; push completed work to main).

### Completed
- **Live AI is off by default** (ADR-013).
  - No Claude request is sent unless `AI_LIVE_ENABLED` is exactly `true` **and** `ANTHROPIC_API_KEY` and `AI_USAGE_SIGNING_SECRET` are set.
  - The UI and API say why AI is unavailable (`ai_disabled_reason`).
  - There are no background or scheduled AI functions.
  - Every test uses a mocked Claude.
- **Daily caps (owner decision):**
  - US$0.50 for development agents;
  - US$0.25 per hotel;
  - US$0.25 across all hotels together.
  - All are configurable in Netlify.
- **Server-signed usage, reserve then settle** (ADR-016; closes Vera M2/M4 and second-review F2/F4).
  - Before every Claude call the database reserves the call's worst-case cost.
  - The reservation is signed (HMAC-SHA256) and checked atomically against the caps and a rate limit of 60 per user per 10 minutes.
  - After the call it is settled to the real cost.
  - Members cannot forge, replay or stretch usage, and no call starts without a reservation.
- **Development Agent Console content checks** (Vera M5; the owner kept `.tsx`/`.md`/`.json`).
  - `codeSafety.ts` refuses dangerous content at creation, on the detail view and at both approval stages. A tokenizer pass catches the obfuscation Vera demonstrated.
  - TSX proposals carry a "Contains executable code" badge.
  - Repository text is defanged (L5).
  - The landing feature list is now **data** (`public/content/landing-features.json`). Its component is not console-editable, so no console-editable code runs in the signed-in browser.
- **Deployment preparation (Finn)**
  - CSP: `img-src 'self'`, no wss, no Open-Meteo in `connect-src`, and a build-time meta policy that pins `connect-src` to the exact Supabase project origin.
  - `scripts/check_netlify_toml.py` (30 rules).
  - `scripts/verify_deploy.mjs`: a read-only post-deploy check, including the CSP pin and service-role JWT detection.
  - [DEPLOYMENT.md](DEPLOYMENT.md) §10 free-tier limits and §11 verification.
- **Loopback-only test URL overrides** (L3) and invalid pending proposals that cannot be approved (L4).

### Agents, waves and handoffs
| Wave | Agents | Work | Handoff |
|---|---|---|---|
| 1 | **Kai** (main session), **Nova**, **Finn**, *in parallel* | Signed usage, live switch and caps (Kai) · console content checks (Nova) · CSP, deploy checks and free-tier docs (Finn) | → full verification → Vera |
| 2 | **Vera** (security gate) | Reviewed wave 1 | GO with conditions C1–C3 (below) |
| 3 | **Kai**, **Nova**, **Finn**, *in parallel* | Kai: reserve-then-settle (C2/F2/F4) and data-only landing features (C1a) · Nova: tokenizer hardening (C1b) · Finn: pinned CSP (C3) and JWT detection (F7) | → full verification → Vera re-review |

Usage-limit and stop-hook interruptions: the work in progress was pushed as labelled **WIP** commits (`419b367`, `c38a9c9`, `2d3a3d4`) on the feature branch only. Verified states follow them.

### Peer reviews
- **Vera, second review (wave 2): GO with conditions.**
  - **F1 (medium):** the new live-imported allow-listed TSX made console checks the only barrier, and two obfuscated PoCs passed them. Fixed by making the landing text data-only and by Nova's hardening.
  - **F2 (medium):** spend could go unrecorded once the record rate limit was hit. Fixed by reserve-then-settle.
  - **F3 (low):** the CSP wildcard allowed any Supabase project. Fixed by the build-time pin.
  - **F4 (low):** an unsigned platform-spend oracle. Dropped.
  - **F5 (low):** the 3-characters-per-token estimate. Documented trade-off.
  - **F6 (low):** the owner's SQL-editor secret paste. A DEPLOYMENT/manual note was added.
  - **F7 (info):** the JWT role check. Fixed.
- **Vera, re-review (after wave 3): GO with condition C4.**
  - C1–C3, F4 and F7 are fixed. She verified them with rolled-back DB probes: 61st reservation refused, cross-tenant settle refused, double settle refused, reserve payload rejected as a settle, platform and org caps enforced, old functions gone.
  - F5 is accepted as documented.
  - **New F8 (medium):** an allow-listed `*.test.tsx` would run under `npm test`. **Fixed by Kai in this push:**
    - a deny rule for test, spec, story, `__tests__` and `__mocks__` paths (Vera's proposed rule);
    - a vitest exclude for the console-editable folders;
    - a guard test that fails if any file imports from or globs over those folders (negative-tested with a probe file).
  - Remaining residual R1: static checks can be evaded. It is accepted because console-editable TSX is never bundled or run. See [SECURITY.md](SECURITY.md).

### Tests (run by Kai, 2026-12-14, after all fixes)
| Suite | Result |
|---|---|
| SQL tests, real local Postgres + RLS (`npx supabase db reset && bash supabase/tests/run.sh`) | **17/17 files passed, 688 checks** (`15_signed_ai_usage.sql` rewritten for reserve/settle: 29 checks) |
| Unit and component tests, API/Supabase/Claude mocked (`npx vitest run`) | **522 passed** (25 files) |
| Type check / build | clean / built (the CSP meta pin is present in `dist/index.html`) |
| End-to-end, real local stack, Chromium desktop + Pixel 7 | **40 passed, 1 skipped** (the Google redirect) |
| PWA, real Chromium | **14 passed** |
| Hotel agents, live (real local Supabase, **mocked Claude**) | **21/21 PASS**, including "every Claude call was reserved and settled", "no reservation left open" and "live switch off: 503, no Claude call" |
| Dev console, live (real Supabase, **mocked Claude + GitHub**) | **PASSED** (25 checks) |
| `/api/me` live; weather live against **real Open-Meteo** | PASSED; PASSED |
| Validators | agents, skills matrix, docs (0 broken links), required files 44/44, hotel agents, `check_netlify_toml.py` 30/30: all OK |
| Secret scan | 0 findings |

**Not tested:**
- No real Claude call was made. Live AI is off by default and no key exists here, which is the owner's cost decision.
- No real GitHub commit and no hosted deployment.
- Supabase Vault on a hosted project.
- WebKit/Safari.
- Parallel-session load on the AI caps.

### Commits
These are on `claude/wizardly-newton-irlke2`; GitHub confirmed each push.
- WIP `419b367`, `c38a9c9`
- `558e9f7` console checks and demo target
- `eb5aa98` docs
- WIP `2d3a3d4`
- `bb3d584` conditions C1–C3
- WIP `cfe7ce1`
- the commit carrying this report (C4 and docs)

`main` is fast-forwarded to that commit (owner authorization: "push completed work to main").

### Deployment
**None yet.** The free Netlify site and the hosted Supabase project must be created by the owner ([DEPLOYMENT.md](DEPLOYMENT.md)). Nothing paid was provisioned.

### Known limitations
- AI agents show "Live AI is switched off" until the owner sets `AI_LIVE_ENABLED=true` with both secrets.
- Static console checks are not a sandbox (residual R1). Console-editable TSX is therefore never bundled; human diff review stays mandatory.
- The 3-characters-per-token estimate can under-reserve for unusual text (F5).
- Supabase's built-in email allows only about 2 auth emails per hour on the free tier (DEPLOYMENT.md §10).
- The open low findings L6 and L7 remain (SECURITY.md).

### Required owner actions (no secrets in chat)
1. Create the free Supabase project and the free Netlify site from `main` (DEPLOYMENT.md). In the **Netlify UI**, set:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, before the first build;
   - `AI_USAGE_SIGNING_SECRET` (random, at least 32 characters);
   - `GITHUB_TOKEN` (fine-grained) with `GITHUB_OWNER`/`REPO`/`BRANCH`;
   - leave `AI_LIVE_ENABLED` unset until you choose to spend.
2. In the hosted Supabase SQL Editor, run `supabase/manual/set-ai-usage-signing-secret.sql` (same value as Netlify; don't save the snippet) and `promote-super-admin.sql`.
3. Optional, recommended before enabling AI: set an Anthropic Console spend limit as a free backstop.
4. After deploying, run `node scripts/verify_deploy.mjs <site-url>`.
5. Capture the interview screenshots (`docs/INTERVIEWS.md`).

### Next phase
- **Phase 9:** the university demonstration ([DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md)), once the site is deployed.
- **Phase 10:** commercial expansion (future).
- Recommended security follow-up: an AST-based console check (Vera).

## Phase 9 — University demonstration materials

**Status:** local demonstration ready and verified; the hosted demonstration waits on the owner's free Netlify/Supabase setup (Phase 8 owner actions) · **Date:** 2026-12-14 · **Authorized by the owner:** "continue with phase 9"

### Completed
- **Full-stack local run.**
  - Until now the browser tests had never run the Netlify Functions (`/api/*`).
  - `npx netlify-cli dev --offline` fails in this sandbox: its edge-functions layer downloads Deno from a blocked host.
  - Quinn therefore wrote `scripts/dev-functions.mjs`, a dependency-free local host bound to `127.0.0.1`. It serves `dist/` and every `netlify/functions/*.mts` at its `config.path`. It strips all AI and GitHub secrets, so live AI and GitHub are always off there.
  - It is not Netlify: the `netlify.toml` headers are not applied.
- **Demo test suite:** `e2e/demo.spec.ts` with `playwright.demo.config.ts`, 12 tests in real Chromium. It walks the presentation path:
  - health and auth APIs;
  - the public pages;
  - sign-up with email confirmation;
  - a hotel with demo data;
  - the dashboard with the **real Open-Meteo** weather card and attribution;
  - reservation, room assignment, check-in;
  - a card number refused in the folio, then a payment;
  - check-out and the automatic housekeeping task;
  - the hotel agents in the AI-off state, with no Claude request;
  - a non-admin denied `/agents` (redirect, API 403, self-promotion refused);
  - a super_admin seeing the console with 15 agents;
  - the Pixel 7 dashboard.
- **Evidence:** 13 real screenshots of the local stack in [evidence/local-demo/](evidence/local-demo/README.md), each labelled with what it shows. These are local captures with demo data and live AI off, not the hosted site and not interview screenshots.
- **Presenter script and collaboration record:**
  - [DEMO_SCRIPT.md](DEMO_SCRIPT.md): 12–15 minutes, every step mapped to an assignment requirement, with a Plan B for anything that needs the hosted site or keys.
  - [COLLABORATION.md](COLLABORATION.md): who did what across Phases 1–8, with sources.
- **Checklist audit (Echo):**
  - every "Done" row was checked against files that exist;
  - stale counts and statuses were corrected;
  - rows 41–43 were added.
- **Fixes found while preparing the demo:**
  - **Netlify Functions directory.** The function unit tests sat in `netlify/functions/`, where Netlify would deploy them as functions. They moved to `netlify/tests/functions/`, and `check_netlify_toml.py` now enforces that only `*.mts` entry points live there (31 rules).
  - **Console AI-off message.** The console blamed a missing `ANTHROPIC_API_KEY` even when live AI was simply switched off. It now shows the server's real reason ("Switched off"). Its example prompt also pointed at a file that does not exist; it now points at the data file the console may edit.
  - **Weather tiles.** On phones the 5-day forecast text spilled out of its tiles; it now uses 3 columns on narrow screens.
  - **Housekeeping SQL test.** `11_housekeeping.sql` counted audit rows from other runs; its audit checks now count only their own task or organization.
  - **Knowledge examples.** Three examples broke on this environment or had stale expectations; all **31 runnable examples pass again** (5 are documentation-only).
  - **Stale docs:**
    - tool and agent counts and the old $5/$2 budget figures (AI_AGENTS.md, AGENT_CONSOLE.md, INTERVIEWS.md);
    - ADR-003 and ADR-004 amendments (paths as built; `prebuild`, not CI, keeps the registry fresh).

### Agents, waves and handoffs
| Wave | Agents (parallel) | Work | Handoff |
|---|---|---|---|
| 1 | **Quinn**, **Echo** | Quinn: local Functions host, demo suite, screenshots · Echo: presenter script, collaboration summary, checklist audit | Quinn's findings (functions directory, mobile tiles, denial UX) → Kai; Echo's 10 inconsistencies → Kai |
| 2 | **Kai** | Fixed the findings above, recaptured the screenshots, re-ran the knowledge examples | → Vera |
| 3 | **Vera** | Phase 9 review | GO; two low items fixed by Kai (below) |

### Peer reviews
- **Vera: GO.**
  - `dev-functions.mjs` binds only to `127.0.0.1` and has no path traversal.
  - The console text shows variable names only.
  - The moved tests and the new checker rule are correct.
  - She viewed every changed screenshot: no secrets, and the guest data is fake.
- **Two low items, both fixed:**
  - The e2e "local database only" guard was a substring match. It is now an exact hostname check in `e2e/helpers/db.ts`.
  - A malformed URL could crash the local Functions host. It now answers 400, verified with `curl`.
- **Caption for screenshot 11:** it now says the user is redirected, not shown a denial message.

### Tests (run by Kai, 2026-12-14, after all fixes)
| Suite | Result |
|---|---|
| Demo suite, real Chromium against the local full stack (`npx playwright test -c playwright.demo.config.ts --trace off`) | **12 passed**. Quinn saw one transient Open-Meteo failure in 5 earlier runs; the cause was not verified, so the live weather step can be flaky |
| End-to-end (`npx playwright test --trace off`) | **40 passed, 1 skipped** (the Google redirect) |
| PWA | **14 passed** |
| SQL tests (`bash supabase/tests/run.sh`) | **17/17 files passed** |
| Unit and component tests (`npx vitest run`) | **523 passed** (25 files) |
| Type check / build | clean / built |
| Knowledge examples (`EXAMPLES_DATABASE_URL=… python3 scripts/run_knowledge_examples.py`) | **31 passed, 0 failed, 5 not executable** (documentation-only) |
| Validators | agents, skills matrix, docs (0 broken links), required files 44/44, hotel agents, `check_netlify_toml.py` 31/31: all OK |
| Secret scan | 0 findings |

**Not tested:**
- the hosted site;
- a real Claude call;
- a real GitHub commit;
- WebKit/Safari and real phones;
- `netlify.toml` headers, which the local host does not apply.

### Deployment
None. Nothing paid was provisioned.

### Known limitations
- The local Functions host is a stand-in for Netlify.
- A non-admin opening `/agents` is silently redirected rather than shown a message. The server still answers 403; this is a UX choice, kept.
- The live weather step depends on Open-Meteo being reachable.

### Required owner actions
1. Phase 8 hosted setup (see the Phase 8 report above).
2. Rehearse with [DEMO_SCRIPT.md](DEMO_SCRIPT.md). Decide whether to present hosted or local, and whether to switch live AI on for the demo (it costs at most the daily caps).
3. Capture the interview screenshots (`docs/INTERVIEWS.md`); they cannot be generated.

### Next phase
- **Phase 10:** commercial expansion (future, not started).

---

## Phase 10 — Operations expansion (free, in-app) and commercial deferrals

**Status:** **Complete locally; not deployed.** Built in WIP commits, then review fixes (Vera: four passes, final verdict GO for Phase 10), Quinn's verification and bug fix, and Kai's final run on the final code. The Phase 10 work is in the feature-branch history and lands on main as a fast-forward; see `git log` on main for the Phase 10 commit. · **Date:** 2026-12-14 · **Owner scope decision:** "Free in-app features" only ($0, no outside services).

### Completed
- **Scope (ADR-017, Accepted).** Five areas, all inside the existing Netlify and Supabase free stack: maintenance work orders, inventory with an append-only stock ledger, staff shifts, a deterministic occupancy forecast (a pickup-average model, labelled as an estimate), and fixed analytics reports. No new secret, environment variable, external host or paid resource was added. Source: [DECISIONS.md](DECISIONS.md) ADR-017.
- **Deferred (ADR-018, Proposed, not built).** Payments, subscriptions and SaaS billing, and channel integrations. Research is blocked: `docs.stripe.com` and `www.pcisecuritystandards.org` could not be reached (`getaddrinfo ENOTFOUND`, 2026-12-14). Channel and OTA documentation was not attempted. The ADR holds design requirements only, and no vendor fact is verified. Source: [research/commercial-expansion.md](research/commercial-expansion.md).
- **Database.** `supabase/migrations/20261220000001_operations_expansion.sql`: four tenant tables (`maintenance_work_orders`, `inventory_items`, `inventory_movements`, `staff_shifts`), write RPCs as `security invoker` wrappers over `private` definer implementations, and read RPCs for the list, staffing summary, forecast and analytics. Rules: [DATABASE.md](DATABASE.md) "Operations expansion".
- **Hotel-agent tools.** `supabase/migrations/20261220000002_hotel_agent_ops_tools.sql`. The catalogue grew from 21 to 33 tools, of which 16 are write tools, and every write needs human approval. Max, Ivo, Sam, Rhea and Ada moved from limited to active. Echo checked `hotel-agents/registry.json`: 12 active and 3 limited (Grace, Nyx, Cyrus). Rules: [AI_AGENTS.md](AI_AGENTS.md) "Phase 10 operations tools".
- **Screens.** `/maintenance`, `/inventory`, `/shifts` and `/reports`, in `src/routes/{Maintenance,Inventory,Shifts,Reports}.tsx`. The data layer is `src/lib/opsExpansion.ts`, which calls the RPCs directly, so these screens do not need the Functions host.
- **Architecture record.** ADR-017 was amended after implementation (Rowan), so it matches the migration. ARCHITECTURE §10 was added ([ARCHITECTURE.md](ARCHITECTURE.md)).
- **Documentation (Echo).** `ROADMAP.md` (Phase 10 row), `ASSIGNMENT_CHECKLIST.md` (rows 20, 21, 36–38, 42, 43; new rows 44 and 45), `DEMO_SCRIPT.md` (Section 9a, Phase 10 demo, with the timing table kept at 15:00; stale agent counts corrected), `DEMONSTRATION_CHECKLIST.md` (rows 24 and 25), `COLLABORATION.md` (Phase 10 section), and the `docs/README.md` index. In the final pass (2026-12-14) every placeholder for a final result was replaced with the final run's result, and the Phase 10 status was set to complete locally.
- **Review rounds and fixes (Vera, four passes).** First pass: GO with conditions (0 critical, high or medium; lows P10-L1 to L6; info P10-I1). Re-review: GO with conditions (fixes hold; the Phase 10 UI is clean; new lows P10-F1 to F3). Final re-check: GO with conditions (new lows P10-R1 regression and P10-R2). Final check of migration `20261220000005`: **GO for Phase 10**; residuals N1 (low, documented) and N2 (info, fails closed). The findings, the fixes and the residual limits are logged in [SECURITY.md](SECURITY.md) "Phase 10 findings and status". This report summarises them and does not repeat the table.
- **Quinn's verification and bug fix.** Quinn's verification wave found that a table scroll region could not be reached by keyboard. Quinn fixed it. Kai merged the nested scroll regions on `/reports` into one region. Quinn's mobile and role specs (`e2e/operations-expansion.mobile.spec.ts`, `e2e/operations-roles.spec.ts`) joined the suite.
- **Final run.** Kai ran every suite on the final code (local stack, live AI off, Claude and GitHub mocked). The results are in "Tests" below.

### Files
- Changed in the Phase 10 commits: 56 paths, from `git diff --name-only 80c6aac HEAD` (checked 2026-12-14). The full list is in that command's output. Main groups:
  - **Decisions and docs:** `docs/DECISIONS.md`, `docs/ARCHITECTURE.md` (§10), `docs/DATABASE.md`, `docs/AI_AGENTS.md`, `docs/research/commercial-expansion.md`, `docs/README.md`, and the Phase 10 updates to `docs/ROADMAP.md`, `docs/ASSIGNMENT_CHECKLIST.md`, `docs/DEMO_SCRIPT.md`, `docs/DEMONSTRATION_CHECKLIST.md`, `docs/COLLABORATION.md`, `docs/PROGRESS.md`.
  - **Migrations:** `supabase/migrations/20261220000001_operations_expansion.sql`, `supabase/migrations/20261220000002_hotel_agent_ops_tools.sql`.
  - **Tests:** `supabase/tests/41_operations_expansion.sql`, `supabase/tests/42_hotel_agent_ops_tools.sql`, `e2e/operations-expansion.spec.ts`, `src/routes/OperationsScreens.test.tsx`, `src/lib/opsExpansion.test.ts`, `src/components/ops.test.tsx`, `netlify/lib/hotelAgents/hotelAgents.test.ts`, `src/routes/HotelAgents.test.tsx`.
  - **Agents:** `hotel-agents/registry.json`, `hotel-agents/tools.json`, `hotel-agents/prompts/{analytics,inventory,maintenance,revenue,staff-management}.md`, `knowledge/hotel/{analytics,inventory,maintenance,revenue,staff-management}/`, `netlify/generated/hotel-agents.json`, `netlify/lib/hotelAgents/{tools,validate}.ts`, `scripts/validate_hotel_agents.py`.
  - **App:** `src/router.tsx`, `src/components/{AppShell,OpsFields,ProposalArgs}.tsx`, `src/lib/{opsExpansion,opErrors,roles,proposalArgs,safeUrl}.ts`, `src/routes/{Maintenance,Inventory,Shifts,Reports,HotelAgents,AgentsConsole}.tsx`. `AgentsConsole.tsx` is in the console area, so it is in Vera's review scope.
- **New files in the review-fix and verification rounds** (existence checked by Echo with `ls` on 2026-12-14):
  - Migrations: `supabase/migrations/20261220000003_phase10_review_fixes.sql`, `20261220000004_phase10_rereview_fixes.sql`, `20261220000005_phase10_final_fixes.sql`.
  - SQL tests: `supabase/tests/43_phase10_review_fixes.sql`, `44_phase10_rereview_fixes.sql`, `45_phase10_final_fixes.sql`.
  - Browser tests: `e2e/operations-expansion.mobile.spec.ts`, `e2e/operations-roles.spec.ts`.
  - App: `src/components/ProposalArgs.tsx` and `src/lib/proposalArgs.ts` (human-readable approval-card arguments, with labels for free text), `src/lib/safeUrl.ts` (https guard for console links).
- **Commit state (Echo's check, 2026-12-14).** At the start of Echo's pass, migration `20261220000005` and test `45` were untracked, test `44` was modified, and `docs/SECURITY.md`, `docs/AI_AGENTS.md`, `docs/DATABASE.md` and `scripts/validate_hotel_agents.py` were modified. At a later check, WIP commit `088848b` contains all of them (`git show --stat 088848b`), and the only uncommitted changes were the Phase 10 documentation files listed under "Commits". Echo has not committed.

### Agents, waves and handoffs
The commit messages do not name agents. The agent assignments below come from the orchestrator's brief, not from the repository.

| Wave | Agents | Work | Handoff |
|---|---|---|---|
| 1 | **Rowan**, **Ellis** | Rowan: ADR-017/018, commercial research, ARCHITECTURE §10 (`47a4d1f`, `6a8f5a2`). Ellis: operations migration and 41 SQL checks (`d88f998`) | Rowan reconciled ADR-017 with the migration as built |
| 2 (two tasks in parallel) | **Alex** (both tasks, per the brief) | Operations screens (`510f412`); hotel-agent operations tools, migration 42 and 131 SQL checks (`6f837dd`); interim UI and tool edits (`5c558a2`, labelled incomplete) | → Vera (review); → Quinn (verification, pending) |
| Review 1 | **Vera** | First pass: backend, agent tools, approval rules: GO with conditions | → fix waves |
| Fix waves (after review 1, and after each later review) | Alex (full-stack-engineer): server fixes in migrations `20261220000003` to `05` and tests 43–45, and the approval-card UI fix; Kai: Reject button driven by `can_reject`, `safeHttpsUrl` console-link guard, single scroll region on `/reports` | Argument-aware approvers, reserved idempotency-key prefix, card-number guard in SQL and TypeScript, plain-text and human-readable approval card, UUID handling, reject authorization (SECURITY.md) | → Vera re-review |
| Reviews 2–4 | **Vera** | Re-review; final re-check; final check of migration `20261220000005` | GO for Phase 10 after review 4 (residuals N1 and N2 documented) |
| Verification | **Quinn** | Verification wave: browser specs (mobile and role specs added); found a keyboard-focus bug in a table scroll region and fixed it | → Kai (integration) |
| Integration | **Kai** | Merged the nested scroll regions on `/reports` into one region; ran the final verification on the final code; recorded the results | → Echo (documentation check) |
| Docs | **Echo** | This report, the documentation listed under Completed, and the final replacement of every placeholder for a final result | → Kai |

Fix-wave owners confirmed by Kai: three server fix waves by Alex (after Vera's first review, re-review and final re-check), one UI fix wave by Alex (approval card), and small UI changes by Kai. Earlier WIP commits (`d04fe67`, `5c558a2`) are labelled incomplete in their messages; they are the record of the work in progress before these waves.

### Peer reviews
- **Vera, four passes: GO for Phase 10.** The findings, fixes and residual limits are logged in [SECURITY.md](SECURITY.md) "Phase 10 findings and status". This report summarises them and does not repeat the table.
  1. **First pass** (backend, agent tools, approval rules): GO with conditions. 0 critical, 0 high, 0 medium; six low (P10-L1 to L6) and one info (P10-I1). Rolled-back probes confirmed tenant isolation of every new RPC, private helpers not client-callable, the append-only stock ledger (including TRUNCATE), unit costs hidden from housekeeping, and pinned agent arguments.
  2. **Re-review** (fixes for L1–L5 and I1, and the Phase 10 UI): GO with conditions. The fixes hold, and the UI is clean (plain-text rendering, no costs for housekeeping, role gating matches the database). New lows P10-F1 to F3; info P10-Ia to Ic.
  3. **Final re-check** (F1–F3, Ib, Ic): GO with conditions. New low P10-R1 (a regression from F2) and P10-R2; info P10-I-1.
  4. **Final check of migration `20261220000005`** (R1, R2, I-1): **GO for Phase 10**. Residuals: N1 (low, documented) and N2 (info, fails closed).
  - **L6** (guest details in free text) is an accepted, documented limitation (ADR-017, point 5; see Known limitations). The Phase 10 IDs carry a `P10-` prefix, so they do not clash with the Phases 4–7 item L6.
- **Quinn, verification wave and bug fix.** Quinn's verification found that a table scroll region could not be reached by keyboard, and fixed it. Kai then merged the nested scroll regions on `/reports` into one region. The final run is under Tests.
- **Echo, documentation review.** This report, the checklist, the demo script, the demonstration checklist, the roadmap and the collaboration summary were updated and checked. Validator outputs are below.

### Tests (final run by Kai, 2026-12-14, on the final code)
Conditions: local Supabase stack, live AI off, Claude and GitHub mocked.

| Suite | Command | Result |
|---|---|---|
| SQL suite (real local Postgres, RLS) | `npx supabase db reset`, then `bash supabase/tests/run.sh` | **22 files passed, 0 failed; 1,371 checks** |
| ↳ `41_operations_expansion.sql` | (part of the SQL suite) | 314 checks |
| ↳ `42_hotel_agent_ops_tools.sql` | (part of the SQL suite) | 133 checks |
| ↳ `43_phase10_review_fixes.sql` | (part of the SQL suite) | 131 checks |
| ↳ `44_phase10_rereview_fixes.sql` | (part of the SQL suite) | 63 checks |
| ↳ `45_phase10_final_fixes.sql` | (part of the SQL suite) | 42 checks |
| Unit and component tests | `npx vitest run` | **30 files, 596 passed** |
| Type check and build | `npm run typecheck`, `npm run build` | type check clean; build OK |
| End-to-end, real local stack (Chromium desktop, Pixel 7) | `npx playwright test --trace off` | **48 passed, 1 skipped of 49** (the skip is the redirect to Google). Includes `e2e/operations-expansion.spec.ts` (desktop), `e2e/operations-expansion.mobile.spec.ts` (Pixel 7: no horizontal overflow, buttons at least 44 px, axe) and `e2e/operations-roles.spec.ts` (housekeeping and front desk, real stack) |
| PWA | `npx playwright test -c playwright.pwa.config.ts --trace off` | **14 passed**. One earlier attempt failed to start its web server, probably because the port was still held by the previous suite; the rerun passed 14/14 |
| Demo | `npx playwright test -c playwright.demo.config.ts --trace off` | **12 passed**. One earlier run stopped after 3 during concurrent database activity; the rerun passed 12/12 |
| Live: `live-me.mts` | `node --experimental-strip-types --env-file=.env.local netlify/tests/live-me.mts` | PASSED |
| Live: `live-hotel-agents.mts` | (same pattern) | **ALL PASSED**, 21 checks, mocked Claude. It does not exercise the Phase 10 tools |
| Live: `live-dev-console.mts` | (same pattern) | PASSED (Claude and GitHub mocked) |
| Live: `live-weather.mts` | `NODE_USE_ENV_PROXY=1 node --experimental-strip-types netlify/tests/live-weather.mts` | PASSED against the real Open-Meteo API |
| Live: `live-weather-e2e.mts` | (same pattern) | **First run FAILED (8 checks); immediate rerun PASSED all checks.** Transient; cause not verified. The same pattern was seen in Phase 9 |
| Knowledge examples | `python3 scripts/run_knowledge_examples.py` | 31 passed, 0 failed, 5 not executable (documentation-only). Run by Quinn earlier on 2026-12-14; not re-run after the final security fixes, which do not touch the examples |
| Agent team | `python3 scripts/validate_agents.py` | OK |
| Skills matrix | `python3 scripts/build_skills_matrix.py --check` | matrix up to date |
| Hotel agents | `python3 scripts/validate_hotel_agents.py` | OK: 15 agents, 33 tools (16 write), 38 example cases |
| Hotel agent registry | (reported by Kai; command not recorded in this report) | up to date |
| Netlify and CSP rules | `python3 scripts/check_netlify_toml.py` | 31 passed, 0 failed |
| Docs and required files | `python3 scripts/validate_docs.py`, `python3 scripts/check_required_files.py` | 0 broken internal links; 44/44 required paths (output below) |
| Secret scan | `git add -A && python3 knowledge/security-engineer/examples/02-secret-scan/secret_scan.py` | **0 findings** (Kai, 2026-12-14). Repeat it before the commit: the documentation changed after that run |

Not verified: the hosted site and any deployment; real Claude calls, including the Phase 10 tools; Safari and iPhone; concurrent stock races; deleting a property that has stock history (the append-only ledger probably blocks the cascade, untested); the forecast's accuracy. No Phase 10 screenshots exist.

### Commits
- **Phase 10 commit:** see `git log` on main for the Phase 10 commit. The Phase 10 work is in the feature-branch history (`claude/wizardly-newton-irlke2`) and lands on main as a fast-forward. This report records no hash.
- WIP commits on `claude/wizardly-newton-irlke2`, oldest first. They are the record of the work in progress, before the review fixes were verified; each message is as written in git.
  - `47a4d1f` ADR-017/018, commercial research, DB layer in progress
  - `d88f998` operations expansion DB layer (migration and 294 SQL checks)
  - `6a8f5a2` reconcile ADR-017 and ARCHITECTURE §10 with the built migration
  - `6f837dd` hotel-agent operations tools (12 new tools, migration, 131 SQL checks)
  - `5c558a2` in-progress UI and hotel-agent tool edits (incomplete)
  - `510f412` operations screens (maintenance, inventory, shifts, reports)
  - `d04fe67` in-progress review fixes and docs (incomplete)
  - `5563b41` human-readable proposal args, https guard for console links
  - `2722917` draft phase report, roadmap, checklist, demo and collaboration docs; review-fix migration in progress
  - `4b7fc49` progress note fix; review fixes in progress
  - `66ca15a` review fixes L1–L4, I1 (argument-aware approvers, reserved proposal keys, card guard)
  - `9b3a9e0` docs sync for card guard, example count and ADR-003 note
  - `76a28df` in-progress QA tests and re-review fixes (incomplete)
  - `ea4d932` QA mobile and role e2e specs, extra SQL checks, single scroll region for report tables
  - `1c73ad7` re-review fixes F1–F3 (migration 0004, 63 SQL checks)
  - `1835ad1` security log for Phase 10 reviews; final fixes in progress
  - `088848b` final fixes R1, R2, I-1 (migration 0005, 42 SQL checks); security log final status
- **Push to GitHub: not verified by Echo.** In this clone, the remote-tracking ref `origin/main` is `80c6aac` (Phase 9). `git merge-base --is-ancestor origin/main HEAD` succeeds. This is a local check, not a GitHub API check.

### Deployment
None. Nothing is deployed. The Phase 8 owner actions are still outstanding. Phase 10 adds no new provisioned service.

### Known limitations
- **Forecast is an estimate.** It is a pickup average over the same weekday in the last 8 weeks. It does not model events, pricing or seasonality, and it is not validated. The demo property reports `no_history = true`, because its seeded reservations share one `created_at`, so the forecast falls back to rooms already on the books. Cancellations have no timestamp, so the pickup counts net bookings only (ADR-017, point 4).
- **Sellable rooms** use the current out-of-order status for every date, because there is no dated out-of-order calendar.
- **Shift overlap** ignores daylight-saving changes and is not checked across properties (ADR-017, point 6).
- **Staff labels (implemented, migration `20261221000001`).** The screens show "You" for the caller and the display name of other members, read through `list_organization_members` (same organization only; user id, display name and role). A member with no display name falls back to `Role ·1234` (role plus the last four characters of the id). The profiles policy is unchanged (own row only).
- **L6 is open.** The free-text fields (work-order title, description and resolution note, shift note, movement note) can still hold guest details. The digit-run guard catches card-like numbers only. The database cannot prove that free text is free of personal data. This is enforced by UI guidance and review (ADR-017, point 5).
- **Agents** can only propose writes. They cannot clear a work-order assignee, create inventory items or record unit costs. Rhea and Ada have no write or rate tool. Model-supplied user ids come from earlier tool results or from the user (DATABASE.md, "Limits that remain").
- **Card-number detection is heuristic.** Residual cases are listed in [SECURITY.md](SECURITY.md) "Phase 10 findings and status" (P10-L3 and N1).
- **Not verified:** the hosted site and any deployment; any real Claude call, including the Phase 10 tools; Safari and iPhone; concurrent stock races; deleting a property that has stock history (untested; the append-only ledger probably blocks the cascade); the forecast's accuracy. The final SQL, e2e and unit counts are verified (Tests above).
- **Owner-side work** is unchanged: interview screenshots, and the Phase 8 hosted setup.

### Decisions
- **ADR-017 Accepted** (owner, 2026-12-14): free in-app scope. Amended after implementation by Rowan.
- **ADR-018 Proposed:** payments, subscriptions and channel integrations are deferred. Each part needs owner approval, Vera's review and its own ADR.
- **ADR-003 paths:** already amended (2026-12-14) to say the build uses `hotel-agents/` and `knowledge/hotel/`. The stale open-item note in AI_AGENTS.md was replaced in this phase.
- **Example-case count:** the "Validation" text (in AI_AGENTS.md) said 27 example cases; corrected to 38, matching `validate_hotel_agents.py`.

### Required owner actions
1. Phase 8 hosted setup is still outstanding. A hosted demo of Phase 10 needs it.
2. For ADR-018: decide whether any part is pursued. Each needs accounts, costs, legal terms and a merchant-of-record decision. None is approved.
4. Rehearse DEMO_SCRIPT Section 9a. The segment is verified locally; the rehearsal has not been done.
5. Capture screenshots of the four operations screens (DEMONSTRATION_CHECKLIST rows 24–25). None exists yet.

### Validator output (Echo, 2026-12-14)

```text
$ python3 scripts/validate_docs.py
markdown files: 213, links: 604, external: 5, broken internal: 0          (exit 0)

$ python3 scripts/check_required_files.py
OK      docs/ROADMAP.md  (later phase)
required now: 44/44 present; later-phase paths reported, not enforced      (exit 0)

$ python3 scripts/validate_hotel_agents.py
agents=15 tools=33 (write=16) example cases=38
rpc_args checked against supabase/migrations signatures: 24 tools
OK — all hotel agent checks passed                                          (exit 0)
```

Echo did not run the external link check (`--external`). The 5 external links are unverified.

### Next phase
- **Phase 10 commit (Kai):** Vera's findings are logged in SECURITY.md; the final verification run, the placeholder replacements and Echo's documentation check are done (this report). Before the commit: review the diff, run the secret scan again (the documentation changed after the run recorded above), and commit on the feature branch. Fast-forwarding main needs the owner's authorization.
- **Commercial parts (ADR-018):** no phase is scheduled. Each waits for owner approval and for the research blockers to be cleared.
- ROADMAP has no phase after Phase 10.

---

## Finalisation — assignment audit, staff names, deployment preparation (after Phase 10)

**Status:** complete locally; **not deployed** · **Date:** 2026-12-14 · **Requested by:** Kai, for the owner ("finish the project and make it ready to deploy; no new features") · **Prepared by:** Echo (documentation-validator) · **Not committed.**

### Completed
- **Assignment audit (Echo).** Every row of [ASSIGNMENT_CHECKLIST.md](ASSIGNMENT_CHECKLIST.md) was checked against the repository or a command output. Stale values were corrected: row 3 (a live read-only GitHub check is now recorded), row 4 (59 of the 60 commits carry the `Claude-Session` trailer; the file said 35), row 5 (12 research files; the file said 11) and row 36 (23 SQL files). Rows 21, 22, 37, 44 and 45 were updated, and row 46 (staff names) was added.
- **Staff names (owner decision, 2026-12-14).** The owner decided that staff names are shown. Implemented:
  - migration `supabase/migrations/20261221000001_member_directory.sql`: `list_organization_members` returns only the user id, display name and role of members of the same organization. `profiles` stay own-row only. A sign-up fallback name equal to the email local part is returned as null;
  - UI labels "You" or "Name · Role" (`src/lib/opsExpansion.ts`, lines 66–73);
  - test `supabase/tests/46_member_directory.sql`, **11 checks** (6 `q_eq`, 1 `ok`, 4 `throws`; counted in the file by Echo);
  - [DECISIONS.md](DECISIONS.md) ADR-017 point 5, amended with the owner decision;
  - Vera **GO**, with L1 accepted and L2 fixed ([SECURITY.md](SECURITY.md) "Member directory").
- **Deployment preparation.**
  - [DEPLOYMENT.md](DEPLOYMENT.md) was rewritten as a **15-step owner checklist** (Part 1, steps 1–15; Part 2, free-tier limits; step 11 runs `scripts/verify_deploy.mjs`).
  - [ENVIRONMENT.md](ENVIRONMENT.md) was rewritten (audit 2026-12-14; the four minimum deploy variables are in section A).
  - `pgcrypto` is created in the first migration (`supabase/migrations/20261214000001_identity.sql`, line 6).
  - Commit `8af7c90` applies later review fixes to the deployment and environment docs, to a comment in `supabase/config.jsonc` and to the wording of `supabase/manual/set-ai-usage-signing-secret.sql`.
- **Phase 11 cancelled.** Owner report: Phase 11 (Stripe payments, channel integrations, Safari testing) was started and cancelled by the owner before any code. Repository check: no Phase 11 code, migration, test or document; no Stripe in `src`, `netlify`, `supabase`, `scripts`, `e2e` or `package.json`. ADR-018 stays **Proposed** (deferred). Each part still needs owner approval, accounts, costs, legal terms and Vera's review.
- **Documentation updated:** `ASSIGNMENT_CHECKLIST.md`, `ROADMAP.md` (Phase 8, 9 and 10 rows; new Finalisation and Phase 11 rows), `DEMO_SCRIPT.md` (stale counts and status statements), and the root `README.md` (status block; a broken TODO reference now points to the real local command). **Not edited, as the owner asked:** `DEPLOYMENT.md`, `ENVIRONMENT.md`, `SECURITY.md`. `CLAUDE.md` was not edited either (see Known limitations).

### Files
- Changed by Echo, **uncommitted:** `docs/ASSIGNMENT_CHECKLIST.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`, `docs/DEMO_SCRIPT.md`, `README.md`.
- Read and checked, not changed: `docs/DEPLOYMENT.md`, `docs/ENVIRONMENT.md`, `docs/SECURITY.md`, `CLAUDE.md`, `docs/INTERVIEWS.md`, `docs/DEMONSTRATION_CHECKLIST.md`, `docs/DECISIONS.md`, `docs/README.md` (no new documents, so no index change was needed).

### Agents, waves and handoffs
- Staff names, the deployment checklist and commit `8af7c90`: the commit messages do not name agents, and the brief for this work is not in the repository. The agents are **not recorded here**; Kai to add them if known.
- This audit: Echo alone, one pass, no parallel wave. Read-only checks, then documentation edits.
- Handoffs: **Kai** (replace the final numbers below, re-run the knowledge examples, commit after the secret scan); **Vera** (review of `DEPLOYMENT.md`, `ENVIRONMENT.md` and `SECURITY.md`, which the owner kept under review, and of the `8af7c90` changes); **Quinn** (check the Playwright, PWA, demo and live suites against the final code); **owner** (see Required owner actions).

### Peer reviews
- **Vera, member directory:** GO (SECURITY.md, "Member directory"; L1 accepted, L2 fixed).
- **Vera, `8af7c90` and the deployment docs:** no review record in SECURITY.md was found, so this is **not verified**.
- **Echo, documentation audit:** this section, the checklist, the roadmap and the demo script. Validator outputs are below.

### Tests
Results recorded in this audit (Echo, 2026-12-14, on the working tree after the edits):

| Check | Command | Result |
|---|---|---|
| Agent team | `python3 scripts/validate_agents.py` | OK, all checks passed (15 agents, 24 skills) |
| Skills matrix | `python3 scripts/build_skills_matrix.py --check` | matrix up to date |
| Docs, internal links | `python3 scripts/validate_docs.py` | 213 Markdown files, 642 links, **0 broken internal** (final run, after this section was written; 637 links before it) |
| Docs, external links | `python3 scripts/validate_docs.py --external` | **18 of 18 HTTP 200** (checked before this section was written; the count is the same) |
| Required files | `python3 scripts/check_required_files.py` | **44/44** present |
| Hotel agents | `python3 scripts/validate_hotel_agents.py` | OK: 15 agents, 33 tools (16 write), 38 example cases |
| Netlify and CSP rules | `python3 scripts/check_netlify_toml.py` | **31 passed, 0 failed** |
| Secret scan | `python3 knowledge/security-engineer/examples/02-secret-scan/secret_scan.py` (no staging) | **0 findings** in 742 files |

Results reported by Kai, not re-run by Echo: SQL suite **23 files, 0 failed**; Vitest **596 passed**.

### Final verification

All run by Kai on 2026-12-14 on the final code (after the member directory, pgcrypto and deployment-doc changes), local stack, live AI off, Claude and GitHub mocked unless stated.

| Check | Result |
|---|---|
| `npx supabase db reset` then `bash supabase/tests/run.sh` | 23 files passed, 0 failed, **1,382 checks** (46_member_directory 11) |
| Vitest (`npm test`) | 30 files, **596 passed** |
| `npm run typecheck` / `npm run build` | clean / built |
| Playwright e2e (`npx playwright test --trace off`) | **48 passed, 1 skipped** (Google redirect) |
| PWA (`-c playwright.pwa.config.ts`) | **14 passed** |
| Demo suite (`-c playwright.demo.config.ts`) | **12 passed** (incl. real Open-Meteo) |
| Live scripts | live-me, live-hotel-agents, live-dev-console (Claude + GitHub mocked), live-weather, live-weather-e2e: all PASSED |
| Knowledge examples (`run_knowledge_examples.py`) | **31 passed, 0 failed, 5 not executable.** A first run had 1 failure in the live Open-Meteo error example (expected text missing); the example passed when re-run alone and the full re-run was clean (transient network, cause not verified) |
| Validators | validate_agents OK; skills matrix up to date; required files 44/44; check_netlify_toml 31/31; validate_hotel_agents OK; hotel agent registry up to date; validate_docs 0 broken internal links |
| Secret scan | 0 findings |

Not verified: anything on hosted Netlify or Supabase (not deployed yet), real Claude calls, Google sign-in end to end, real devices and Safari.

Kai replaces this line with the final run: the SQL check total for 23 files, Playwright (desktop and PWA), demo, the live scripts, `run_knowledge_examples.py`, the validators, the secret scan, and the git state (branch, HEAD, `origin/main`).

### Commits
- **Not committed by Echo.** Branch `claude/wizardly-newton-irlke2`, HEAD at the time of the audit: `8af7c90`. GitHub REST (`gh api`, read-only, 2026-12-14) reports the same commit for the branch.
- Commits after the Phase 10 commit (WIP messages, as written): `7c171e3` (staff names via the member directory), `bbe6535` (staff labels and the owner decision), `4c252b1` (deployment checklist, environment docs, pgcrypto), `8af7c90` (security-review fixes to the deployment and environment docs).
- **Phase 10 commit on `origin/main`:** `665e590` (GitHub REST, 2026-12-14). `main` is **4 commits behind** the feature branch.
- The local `main` ref is stale (`5db9b69`, the initial commit). Use `origin/main`.
- Push: the feature branch on GitHub is at `8af7c90`. No other push was made by Echo.

### Deployment
**Not deployed.** Echo verified no Netlify site, no hosted Supabase project, no Google OAuth client and no hosted migration. [Not verified: whether the owner has created any of these; no access from this session.] `main` does not yet contain the staff-name migration (`20261221000001`), test 46, the `pgcrypto` change or the deployment checklist. The owner must authorize the merge before Netlify deploys `main`.

### Known limitations and gaps
Required but missing, or not verifiable from the repository:

1. **Deployment: not done** (owner work, see below). Merging the feature branch into `main` is needed first.
2. **Interview screenshots: missing** (`docs/DEMONSTRATION_CHECKLIST.md` 1–5). Five saved answers exist in `docs/evidence/interviews/` (verified to exist). No screenshot exists in the repository, and none was made up.
3. **Demo screenshots: missing** for items 6–8, 12, 14–21, 23, 24 and 25:
   - 6–7 (GitHub browse, knowledge example) are not captured;
   - 8 and 19 need the hosted site;
   - 12 has only the AI-off banner (`10-hotel-agents-ai-off.png`), not a chat;
   - 14–17 need the key and the GitHub token;
   - 18 needs Netlify;
   - 20–21 need a device and HTTPS;
   - 23 has no Playwright report in the repository;
   - 24–25 (the Phase 10 screens and the approval card): none exists.
   Items with local captures in `docs/evidence/local-demo/`: 9 (`04-dashboard-weather.png`), 10 (`05`–`08`), 11 (`09-housekeeping-after-checkout.png`), 13 (`12-console-agent-list.png`) and 22 (`11-non-admin-denied-agents.png`). Items 1–5 have no screenshot (see item 2).
4. **Live AI not verified:** no real Claude call, including the Phase 10 tools. The hotel-agent live script (21/21) is mocked and does not exercise the Phase 10 tools.
5. **GitHub commit and Netlify redeploy not verified:** mocked only.
6. **Google sign-in not verified end to end** (the redirect is skipped locally).
7. **Real devices not verified:** iPhone and Android installation and the offline check (need HTTPS, so after the deploy). WebKit and Safari were not tested.
8. **Knowledge examples not re-run in this audit.** The last recorded result is 31 passed, 0 failed, 5 not executable (Quinn, earlier on 2026-12-14). Kai should re-run `python3 scripts/run_knowledge_examples.py` before the commit.
9. **Playwright, PWA, demo and live suites** are not re-run by Echo. Their numbers are in Final verification (pending).
10. **`CLAUDE.md` is stale:** its "Current phase" still says Phases 1–7 are complete and Phase 8 is blocked. It was not edited, because it is the project rules file; Kai or the owner should update it.
11. **`docs/COLLABORATION.md`** (Phase 10 section) and the Phase 10 "Commits" note predate the confirmation of `665e590`. Not edited.
12. **Free-plan limits and credit figures** in `DEPLOYMENT.md` were not re-read. The cited vendor pages returned HTTP 200 in the external check, but their figures are unverified as of today.
13. **Review of `DEPLOYMENT.md`, `ENVIRONMENT.md`, `SECURITY.md` and `8af7c90`:** pending Vera, as the owner asked (see Peer reviews).
14. **Hosted Supabase behaviour** (Vault, extensions on the hosted plan, the `db push --remote` result, the auth limits) is not verified. `DEPLOYMENT.md` lists these as unverified too.
15. **Team A subagents in a new session** (ASSIGNMENT_CHECKLIST row 7): the owner confirms this (INTERVIEWS.md, "Optional").
16. Open items already listed in the Phase 10 section (concurrent stock races, a property with stock history, forecast accuracy, L6 free-text personal data, the Vera residuals N1 and N2) still apply.

### Required owner actions
Nothing below has been done. Kai and Echo cannot do them.

**A. Deploy (DEPLOYMENT.md; free accounts only; no secrets in chat)**
1. Authorize the merge of `claude/wizardly-newton-irlke2` into `main` (4 commits; the merge is the owner's decision).
2. Steps 1–3: accounts (Supabase Free, Netlify Free), the Supabase project, the extension check.
3. Step 4: `npx supabase db push --remote --dry-run`, then `npx supabase db push --remote`.
4. Step 5: Netlify import from GitHub, branch `main`, the four `VITE_*` and `SUPABASE_*` variables (not marked secret), deploy; leave deploy previews off.
5. Step 6: Supabase Auth Site URL and redirect URLs. Step 7: Google sign-in (optional).
6. Step 8: first sign-up (Supabase's built-in email is limited; see step 8). Step 9: promote the super administrator once, with `supabase/manual/promote-super-admin.sql`.
7. Step 10: create the hotel with demo data. Step 11: `node scripts/verify_deploy.mjs https://<site>.netlify.app`. Step 12: the four manual checks.
8. Steps 13–14 (optional): live AI (a paid choice, with the spend caps in ENVIRONMENT.md) and the GitHub token for the console. Step 15: keep it running for demos.
9. After the HTTPS deploy: install on an iPhone and an Android phone, and run the offline check (DEMONSTRATION_CHECKLIST 20–21).

**B. Screenshots (DEMONSTRATION_CHECKLIST.md)**
- Interviews 1–5: screenshots of the conversations (the saved answers exist).
- 6–7: the repository browse on GitHub and a knowledge example.
- 8, 19: the hosted site. 18: the Netlify Deploys page.
- 12, 14–17: after the key and the token (live AI off, so no capture is possible before then).
- 20–21: the phone install and the offline check.
- 23: the Playwright report (`npx playwright test --trace off --reporter=html`).
- 24–25: the Phase 10 screens and the approval card (no capture exists yet).

**C. Rehearsal:** run `DEMO_SCRIPT.md` end to end, including Section 7A and Section 9a, and check the Plan B lines.

**D. Decisions and checks:**
- Confirm that Team A agents load in a new Claude Code session (ASSIGNMENT_CHECKLIST row 7).
- Live AI on or off (ADR-013); if on, the console target branch (`GITHUB_BRANCH`).
- ADR-018: nothing is to be pursued (Phase 11 cancelled). Any future payments, subscriptions or channel work needs a new owner decision.

### Next phase
- No phase is scheduled (ROADMAP).
- Sequence: owner authorizes the merge and deploys (A) → Echo or Kai checks the live URL with `verify_deploy.mjs` → owner captures screenshots (B) → rehearsal (C) → Kai's finalisation commit after the secret scan, and the push → owner's merge authorization for `main`.
