# University Demonstration — Presenter Script (12–15 minutes)

**Owner:** Echo (documentation-validator) · **Prepared:** 2026-12-14 (Phase 9; Section 9a for Phase 10 added and verified locally on 2026-12-14; Phase 10 complete locally, not deployed) · **Requirement numbers** refer to [ASSIGNMENT_CHECKLIST.md](ASSIGNMENT_CHECKLIST.md).

**Sources checked while writing:** [PROGRESS.md](PROGRESS.md) (phase reports, test tables), [DECISIONS.md](DECISIONS.md), [SECURITY.md](SECURITY.md), [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md), [AGENT_CONSOLE.md](AGENT_CONSOLE.md), [AI_AGENTS.md](AI_AGENTS.md), [DEPLOYMENT.md](DEPLOYMENT.md), [INTERVIEWS.md](INTERVIEWS.md), [expert-roster.md](expert-roster.md), and the repository files named below. Every file path and count in this script was checked against the repository on 2026-12-14.

---

## 0. What is real today, and what is not

Read this before you present. The honest position on 2026-12-14 is:

| Capability | Status | Source |
|---|---|---|
| Application, database, RLS, PWA, public pages | **Built and tested locally** (local Supabase stack, real Chromium) | [PROGRESS.md](PROGRESS.md) Phases 3–8 |
| Hosted site (Netlify) and hosted Supabase project | **Not deployed.** Waits on the owner's free accounts | [DEPLOYMENT.md](DEPLOYMENT.md), PROGRESS Phase 8 |
| Real Claude API calls (development and hotel agents) | **Not verified.** Live AI is off by default; no key exists in the build environment | [DECISIONS.md](DECISIONS.md) ADR-013; PROGRESS Phase 8 "Not tested" |
| Real GitHub commit from the console | **Not verified.** Tested with a mocked GitHub API | [AGENT_CONSOLE.md](AGENT_CONSOLE.md) "Verification status" |
| Netlify redeploy after a commit | **Not verified** (needs the owner's Netlify site connected to the repository) | [AGENT_CONSOLE.md](AGENT_CONSOLE.md) |
| Open-Meteo weather | **Live call verified** against the real API. The in-app card needs a Functions host (see Section 4) | PROGRESS Phases 4–7 and 8 (live tests PASSED) |
| Google sign-in | **Not verified end to end.** The redirect to Google is skipped locally | PROGRESS Phase 3 |
| Real iPhone or Android install | **Not verified.** Owner task | [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md) items 20–21 |
| Phase 10 operations screens (work orders, inventory, shifts, forecast, reports) and their agent tools | **Complete locally; not deployed.** Vera's final verdict is GO for Phase 10 and Quinn's final run is recorded (22 SQL files, 1,371 checks; Playwright 48 passed, 1 skipped; 23 SQL files after test 46 in the finalisation run). Staff are shown by name and role ("Maya Torres · Owner"); members without a chosen name show a role and a short id | [PROGRESS.md](PROGRESS.md) Phase 10, [DECISIONS.md](DECISIONS.md) ADR-017 |
| Payments, subscriptions, channel integrations | **Not built, deliberately deferred** (owner scope: free in-app only). Do not present them as features | [DECISIONS.md](DECISIONS.md) ADR-018 (Proposed) |
| Interview screenshots | **Owner's task.** The answers are saved as Markdown | [INTERVIEWS.md](INTERVIEWS.md), `docs/evidence/interviews/` |

**Labels used in this script**

- `[LOCAL]`: runs on the presenter's computer with the local Supabase stack and the Vite UI.
- `[FN]`: needs the Netlify Functions host, which serves `/api/*`. Plain `npm run dev` does **not** serve these routes (see [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md)). Affected: the weather card, `/hotel-agents`, `/agents`.
- `[KEY]`: needs an owner-set key or switch (`ANTHROPIC_API_KEY`, `AI_LIVE_ENABLED=true`, `GITHUB_TOKEN`). Never paste keys into chat.
- `[HOSTED]`: needs the owner's deployed site (Phase 8).
- `[RECORDED]`: show the saved output in the named document. Say it is a recorded run. Do not present it as a run from this demo.
- `[OWNER]`: an action only the owner can take.

---

## 1. Before the audience (not timed)

```bash
cd /path/to/HotelSync          # your clone of https://github.com/Drobens3/HotelSync
npm ci
export DO_NOT_TRACK=1
npx supabase start -x realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta   # Docker must be running
npx supabase db reset          # LOCAL database only: applies migrations and erases local data
scripts/local-env.sh           # writes the git-ignored .env.local from the local stack
npm run dev                    # UI at http://127.0.0.1:5173
```

**Full-stack local run (verified, 12/12 demo tests):** `npm run build && NODE_USE_ENV_PROXY=1 node scripts/dev-functions.mjs`, then open http://127.0.0.1:8888. This serves the SPA and every `/api/*` Function with live AI and GitHub switched off. Details and limits: [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md#running-the-demo-locally). `[FN]` steps work with it; the Plan B column still applies when presenting without the local stack.

Checklist before you start:

1. Sign up with a test address. The confirmation email arrives in Mailpit at `http://127.0.0.1:54324` (see [README.md](../README.md)). Create the demo hotel from onboarding (`/onboarding`), which seeds HotelSync Grand Hotel (150 rooms, fictional guests).
2. Super administrator (needed for `/admin` and `/agents`): the owner runs `supabase/manual/promote-super-admin.sql` after editing the email line. On a hosted project this is done in the Supabase SQL Editor. Running it against the local database is **not verified** in this session. The script says to run it only once, by the owner.
3. Run the validators, which take seconds: `python3 scripts/validate_agents.py` (last line `OK — all checks passed` was observed on 2026-12-14) and `python3 scripts/validate_docs.py`.
4. Keep these tabs ready: `docs/PROGRESS.md`, `docs/ASSIGNMENT_CHECKLIST.md`, `docs/SECURITY.md`, the GitHub repository on branch `claude/wizardly-newton-irlke2`.

---

## 2. Timing overview

| # | Section | Time | Requirements |
|---|---|---|---|
| 1 | The idea and the architecture | 0:00–1:00 | 1, 2 |
| 2 | Team A: 15 Claude Code development agents | 1:00–2:30 | 4, 6–13, 19 |
| 3 | Pre-build interviews | 2:30–3:15 | 14 |
| 4 | Open-Meteo weather | 3:15–4:30 | 2 |
| 5 | GitHub and the Development Agent Console | 4:30–7:00 | 3, 25–31 |
| 6 | Claude Code collaboration evidence | 7:00–8:00 | 4, 19–21, 37 |
| 7 | Hotel PMS workflows | 8:00–10:00 | 1, 15, 39 (tests: 36) |
| 7A | Phase 10 operations: work orders, inventory, shifts, forecast, reports (added in Phase 10) | 10:00–10:45 | 1, 38 |
| 8 | 15 hotel operations agents and their safety model | 10:45–12:30 | 38 |
| 9 | Security and cost controls | 12:30–13:30 | 15, 16, 18, 36, 38 |
| 10 | PWA and offline | 13:30–14:00 | 23, 24, 35 |
| 11 | Tests and quality | 14:00–14:30 | 10, 34, 35, 36 |
| 12 | Close: status, limits, next steps | 14:30–15:00 | 37 |

Section 7A takes 0:45 and is paid for by shorter Sections 8, 9 and 11, so the total stays at 15:00. Sections 8, 9 and 11 are marked with their new lengths below.

---

## 3. Section 1 — The idea and the architecture (1:00)

**Proves:** 1 (application idea), 2 (free external API, architecture context).

**Show**
- `README.md`, top section: the one-paragraph description and the status block. `[LOCAL]`
- `docs/ARCHITECTURE.md`: the system design and the ADR links. `[LOCAL]`
- The landing page `/` in the browser. `[LOCAL]` or `[HOSTED]`.

**Say:** "HotelSync is a multi-tenant hotel management system. The browser is a static app that holds only the Supabase publishable key. Row Level Security in Postgres enforces tenant isolation, and Claude and GitHub are called only from Netlify Functions on the server."

**Plan B:** If the app will not start, show `docs/ARCHITECTURE.md` and say the app is running in the Phase 3–8 local tests (`[RECORDED]`).

---

## 4. Section 2 — Team A: 15 Claude Code development agents (1:30)

**Proves:** 4 (Claude Code used for development), 6 (roster), 7 (15 agent files), 8 (24 skills), 9 (knowledge folders), 10 (worked examples), 11 (models), 12 (personalities), 13 (brains), 19 (orchestrator).

**Show**
- `.claude/agents/`: 15 `.md` files, one per agent, each with name, model, tools, skills and rules. Open `.claude/agents/orchestrator.md` (Kai). `[LOCAL]`
- `.claude/skills/`: 24 folders, each with a `SKILL.md`. `[LOCAL]`
- `docs/expert-roster.md`, "Summary" table: 15 rows with ID, name, role, model and dependencies. `[LOCAL]`
- `knowledge/documentation-validator/examples/01-link-check/README.md`: a worked example with its recorded result (`PASSED`). `[LOCAL]`
- Run `python3 scripts/validate_agents.py` in a terminal. Expected last line: `OK — all checks passed`. `[LOCAL]`

**Say:** "Team A is fifteen Claude Code subagents. Each has a name, a model, a restricted tool list, shared skills and its own knowledge folder. Their worked examples record real output, and validators check that the team stays consistent."

**Plan B:** `docs/agent-brains.md` lists the models and personalities. The validator output is recorded in [PROGRESS.md](PROGRESS.md) Phase 2 and [ASSIGNMENT_CHECKLIST.md](ASSIGNMENT_CHECKLIST.md) row 7.

**Point to stress:** Team A (development) and Team B (hotel operations, Section 8) are separate systems. Team A never receives guest data (ADR-003).

---

## 5. Section 3 — Pre-build interviews (0:45)

**Proves:** 14 (pre-build agent interviews).

**Show**
- `docs/INTERVIEWS.md`: the five interview prompts and the interview log. `[LOCAL]`
- `docs/evidence/interviews/02-api-integration-engineer-miles.md`: the verbatim question, the real request URL and the note that the first attempt was reset and the retry returned HTTP 200. `[LOCAL]`
- `docs/evidence/interviews/03-security-engineer-vera.md`: the security answer. `[LOCAL]`
- **Owner's screenshots** of the live interview conversations. `[OWNER]`. Only show them if the owner has captured them. Do not show placeholders as screenshots.

**Say:** "The owner interviewed the architect, the API engineer, the security engineer, the PWA engineer and the database engineer. Their answers are saved word for word. The interviews were held during the build, not before it. Rowan's answer, for example, was given after Phase 3 was built, so some answers describe what existed at the time and what was planned. Later decisions changed some of the plans, such as the guest-data rule in ADR-014."

**Plan B:** The Markdown answers are the saved record. The screenshots are still the owner's task (`[OWNER]`), so state that they are pending if they are not captured.

---

## 6. Section 4 — Open-Meteo weather (1:15)

**Proves:** 2 (free external API selected and used, with attribution).

**Show**
- Signed-in dashboard `/dashboard`: the Weather card. The card itself carries the attribution "Weather data by Open-Meteo.com" with a link to open-meteo.com. The card loads through `GET /api/weather?property_id=…`. `[HOSTED]`, or `[FN]` locally. Under plain `npm run dev` the card shows the "weather unavailable" state, because `/api/*` is not served (inference from [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md) and `src/lib/weather.ts`).
- `netlify/functions/weather.mts`: the server-side call, caching, validation and timeouts. `[LOCAL]`
- `src/components/WeatherCard.tsx`: the `Attribution` component. `[LOCAL]`
- Live test, in a terminal (it calls the real Open-Meteo API): `node --experimental-strip-types --env-file=.env.local netlify/tests/live-weather.mts`. [PROGRESS.md](PROGRESS.md) records `NODE_USE_ENV_PROXY=1` for the build sandbox, which routes through a proxy. Add it only if your network needs it. Show the output only if the test runs on your network. `[LOCAL]`

**Say:** "Open-Meteo is a free forecast API that needs no key. The server fetches and caches the data, so the browser never calls it directly. The widget shows the attribution that the CC BY 4.0 licence requires."

**Plan B:** [PROGRESS.md](PROGRESS.md) Phase 4–7 and Phase 8 records the live weather test as `PASSED` against the real API, and the Miles interview holds a real HTTP 200 response. Say "recorded", not "live today", unless you ran it during the demo.

---

## 7. Section 5 — GitHub and the Development Agent Console (2:30)

**Proves:** 3 (GitHub repository), 25 (console), 26 (agent conversations), 27 (proposals), 28 (diff previews), 29 (human approval), 30 (GitHub commits), 31 (automatic redeployment).

**Show**
1. The repository: `https://github.com/Drobens3/HotelSync`, branch `claude/wizardly-newton-irlke2`. In a terminal, `git log --oneline --grep=Claude-Session | head` shows the commits that carry the Claude session trailer (35 commits in this clone on 2026-12-14). `[LOCAL]`
2. `/agents`, signed in as the super administrator. The list shows the 15 development agents. Non-admin users are refused (show it with a second account if you have one). `[FN]` + `[HOSTED]` or local super_admin.
3. Open an agent's chat, for example Sable, and send a small request such as "Update docs/console-demo.md with a short note." `[KEY]` for a real reply.
4. The proposal shows a server-computed **diff** against the GitHub base. Say that the agent can only propose. `[KEY]` + `[FN]`.
5. Approval: the owner types the first 8 characters of the proposal's SHA-256 hash, then approves. The approval is bound to that hash, is single-use, and expires after 24 hours. Replaying it is refused. `[KEY]`
6. The commit: the server writes one commit with the Git Data API and a fast-forward-only ref update (`force: false`). Open the commit link on GitHub. `[KEY]` + `GITHUB_TOKEN`. **Decide before the demo** whether the test change goes to `main` (which triggers a Netlify build) or to a test branch. `GITHUB_BRANCH` is set by the owner, and ADR-008 has `main` as the default.
7. "Check deploy status" on the Netlify side. `[HOSTED]` with the Netlify site connected.

**Say:** "The console is for the super administrator only. An agent can propose a change, but nothing is committed until a person has read the diff and approved that exact hash. The commit uses GitHub's API, and it cannot force-push."

**Plan B (recorded, mocked):**
- [AGENT_CONSOLE.md](AGENT_CONSOLE.md) has the full flow diagram and the security controls.
- [PROGRESS.md](PROGRESS.md) Phase 6 and Phase 8: `live-dev-console.mts` **PASSED** (25 checks), with Claude and GitHub **mocked**. Say so.
- The commit and redeploy have **not** been verified against real GitHub or Netlify. Do not claim them as working.

**Points to stress:** repository content is sent to Claude as untrusted data; static content checks run on proposed files (`netlify/lib/devConsole/codeSafety.ts`, Vera M5). Those checks are not a sandbox (SECURITY.md residual R1), so the human diff review is mandatory.

---

## 8. Section 6 — Claude Code collaboration evidence (1:00)

**Proves:** 4 (Claude Code used), 20 (parallel execution), 21 (peer reviews), 37 (documentation of collaboration).

**Show**
- `docs/COLLABORATION.md`: the summary of who did what across Phases 1–8. `[LOCAL]`
- `docs/PROGRESS.md`, "Agents, waves and handoffs" tables for Phase 3 and Phases 4–7. `[LOCAL]`
- `docs/SECURITY.md`, "Review log": Vera's reviews, with the verdicts GO, GO with conditions and the fixed findings. `[LOCAL]`

**Say:** "Work ran in parallel waves: for example, five interviews at once, then five builders at once. Vera reviewed each phase. In Phase 8 her second review set conditions, Kai fixed them, and her re-review gave GO with one more condition. Usage limits interrupted work twice, and the unfinished work was committed as labelled WIP commits."

**Be precise (do not overstate):**
- Echo's documentation review is recorded for the first time in Phase 9 (this script).
- Quinn's review is recorded in Phase 3. Phases 4–8 tests were run by Kai.
- Sable and Wren did not run as separate agents in Phase 3, and Phase 8 had no Sable or Wren wave.

---

## 9. Section 7 — Hotel PMS workflows (2:00)

**Proves:** 1 (application), 15 (sign-in), 39 (demo hotel data). Test coverage is in row 36.

**Show** (sign in as the front-desk or manager account, `[LOCAL]` or `[HOSTED]`)
1. `/dashboard`: KPIs for the demo property (150 rooms). `[LOCAL]`
2. `/reservations/new`: search availability for dates, then create the reservation. The server computes the total (clients cannot set it). `[LOCAL]`
3. `/front-desk`: the arrival list. Check the guest in. Check-in posts the nightly charges and opens the folio. `[LOCAL]`
4. `/reservations/:id`, folio: post a charge and a payment. Type a card-like number (for example `4111 1111 1111 1111`, also with dots or slashes) into a free-text field such as the charge description and show the refusal. The database rejects it (`supabase/migrations/20261215000002_folios.sql`), so card numbers cannot be stored. `[LOCAL]`
5. Check the guest out. Check-out requires a zero balance and creates a cleaning task. `/housekeeping` shows the task. `[LOCAL]`
6. Sign in as a housekeeping account. It sees rooms and tasks, but not guest names (ADR-014). `[LOCAL]`

**Say:** "This is the day-to-day front desk. Money is stored as whole minor units in an append-only ledger. Check-out cannot happen with a balance, and housekeeping never sees guest identities."

**Plan B:** The end-to-end file `e2e/operations.spec.ts` covers the same chain: reservation, assignment, check-in, folio, refused card number, payment, check-out and housekeeping without guest access. It is part of the **40 passed, 1 skipped** result in [PROGRESS.md](PROGRESS.md) Phase 4–7 and Phase 8 (`[RECORDED]`). The demo suite `e2e/demo.spec.ts` (run with `playwright.demo.config.ts`) passed **12 of 12** in the Phase 10 final run (Kai, 2026-12-14, local stack, live AI off). It is a local run; the hosted run waits on Phase 8.

---

## 9a. Section 7A — Phase 10 operations: work orders, inventory, shifts, forecast, reports (0:45)

**Proves:** 1 (application, extended), 38 (hotel operations agents, with the Phase 10 tools). **Status:** complete locally, not deployed. Vera's final verdict is GO and Quinn's final run is recorded ([PROGRESS.md](PROGRESS.md) Phase 10). Present it as a local demonstration; the hosted run waits on Phase 8.

**Show** (`[LOCAL]`: these screens call the Supabase RPCs directly through `src/lib/opsExpansion.ts`, so `npm run dev` is enough. Sign in as an owner or manager.)
1. `/maintenance`: report a work order for a room, assign it to a member and move it to "in progress". Resolving or cancelling a work order does **not** return the room to service. A person does that on the Rooms screen. `[LOCAL]`
2. `/inventory`: add an item, record a receipt, then usage that takes stock below the reorder level. Show the movement history. A mistake is corrected with a new movement; a recorded row is never edited. `[LOCAL]`
3. `/shifts`: schedule a shift for a member, read the staffing summary, then cancel the shift. Cancelling keeps the row. Staff appear by display name (you appear as "You"). A member without a display name falls back to a role and a short id (for example `Role ·1234`). Use fictional names for demo accounts, such as "Maya Torres" and "Liam Chen". `[LOCAL]`
4. `/reports`: the occupancy forecast is labelled as an estimate. The demo hotel has no booking history for the pickup model, so it reports `no_history` and falls back to the rooms already on the books (ADR-017, point 4). Then show the analytics report. `[LOCAL]`
5. `/hotel-agents` (optional): ask Max for the open work orders (a read tool). A write, such as a work order, a stock movement or a shift, appears as a proposal that a person with an allowed role must approve. `[KEY]` + `[FN]`. Without the key, show `hotel-agents/tools.json` (33 tools, 16 of them write tools) and say the live calls are not verified.

**Say:** "These four operations areas use the same database, row-level security and audited stored procedures as the rest of the app. They need no new service and no paid resource. An agent can only propose a write, and a person approves it. The forecast is a simple, explainable estimate. We have not validated it against real bookings."

**Plan B (recorded, final run 2026-12-14, Kai):**
- SQL: `supabase/tests/41_operations_expansion.sql` **314 checks**, `42_hotel_agent_ops_tools.sql` **133**, `43_phase10_review_fixes.sql` **131**, `44_phase10_rereview_fixes.sql` **63**, `45_phase10_final_fixes.sql` **42**. The whole SQL suite: 22 files, 1,371 checks, 0 failed.
- `e2e/operations-expansion.spec.ts` (desktop), `e2e/operations-expansion.mobile.spec.ts` (Pixel 7: no overflow, buttons at least 44 px, axe) and `e2e/operations-roles.spec.ts` (housekeeping and front desk on the real stack): passed in the full Playwright run, **48 passed, 1 skipped of 49**.
- The rules are in [DATABASE.md](DATABASE.md) "Operations expansion", [AI_AGENTS.md](AI_AGENTS.md) "Phase 10 operations tools" and [ARCHITECTURE.md](ARCHITECTURE.md) §10.

**Limits to say out loud:** no hosted run; no real Claude call for the Phase 10 tools; the forecast is unvalidated; no screenshots of these screens exist yet (DEMONSTRATION_CHECKLIST rows 24–25); payments, subscriptions and channel integrations are deferred (ADR-018).

---

## 10. Section 8 — The 15 hotel operations agents and their safety model (1:45)

**Proves:** 38 (hotel operations agents, separate runtime).

**Show**
- `hotel-agents/registry.json`: 15 agents, each with its allowed roles and tools. `[LOCAL]`
- `hotel-agents/tools.json`: 33 tools. Sixteen are write tools, and all sixteen need approval. `[LOCAL]`
- `/hotel-agents` as a manager. Chat with Cleo (Concierge), for example "Will it rain in the afternoon?" It uses `get_weather`. `[KEY]` + `[FN]`
- Write action: ask Aria (Front Desk) to check in a guest. A **proposal card** appears. Approve it as a human. A chat message saying "yes" does not count. `[KEY]` + `[FN]`
- Show the same page as a housekeeping user: fewer agents are offered. `[FN]`

**Say:** "These fifteen agents run inside the hotel app for staff. They have no GitHub or code tools. The server filters their tools by role, fills in the tenant from the session rather than from the model's output, and turns every write into a proposal that a person must approve by exact hash."

**Safety model in order** (from [AI_AGENTS.md](AI_AGENTS.md) and [PROGRESS.md](PROGRESS.md)):
1. The role filter runs on the server against `organization_members`, never on `user_metadata`.
2. Tool arguments are re-validated on the server. The organization, property and user come from the session.
3. Write tools only create proposals. Approval re-checks the role, status, expiry and hash, then consumes the approval atomically.
4. Guest text is wrapped as untrusted data, and prompts forbid card numbers and revealing the system prompt.
5. Spend is reserved before every call and capped (Section 9).

**Plan B (recorded, mocked):** `netlify/tests/live-hotel-agents.mts` **21/21 PASS** against the real local database with **mocked Claude**. It covers prompt injection, a wrong hash, a replay refused with 409, and the live switch off (503, no Claude call) (PROGRESS Phase 8). That run predates the Phase 10 tools and does not exercise them (not verified against the Phase 10 tools; the Phase 10 SQL tests in `42_hotel_agent_ops_tools.sql` cover their database side). Real Claude replies have **not** been tested. Say that the agents' conversational answers are unverified until the owner sets the key.

**Accuracy note (Phase 10, checked 2026-12-14):** the catalogue has **33 tools, 16 of them write tools** (`hotel-agents/tools.json`). Seven agents have no write tool (Morgan, Cleo, Cora, Rhea, Grace, Ada, Cyrus). Twelve agents are `active` and three are `limited` (Grace, Nyx, Cyrus) in `hotel-agents/registry.json`. `python3 scripts/validate_hotel_agents.py` reports the same counts: 15 agents, 33 tools, 16 write. The registry's `status_note` for each limited agent says what it cannot do yet (for example, Nyx has no day close). Say that "limited" means the agent is advisory or read-only in those areas.

**Card-number rule, layered:** the folio RPCs apply `private.looks_like_card_number` (13–19 digits with any short separators, Luhn for 13–15 digits, and "cvv/cvc/security code" followed by 3–4 digits; Phase 10 review fix in `supabase/migrations/20261220000003_phase10_review_fixes.sql`), and the ledger CHECK still rejects runs of 13 or more digits as a last backstop (`supabase/migrations/20261215000002_folios.sql`). The agent tool validator rejects 12 or more in `record_payment.reference` (`netlify/lib/hotelAgents/validate.ts`). Quote the rule that matches the screen you show.

---

## 11. Section 9 — Security and cost controls (1:00)

**Proves:** 15 (Supabase auth), 16 (email/password), 18 (one super administrator), 36 (security testing), 38 (agent safety).

**Show**
- `supabase/tests/02_isolation.sql` and `supabase/tests/08_pii_restriction.sql`: the isolation and PII tests. `[LOCAL]` Run them with `bash supabase/tests/run.sh` if time allows.
- `supabase/manual/promote-super-admin.sql`: the only way to create a super administrator. The first user is never promoted automatically. `[LOCAL]`
- `/hotel-agents` shows **"Live AI is switched off"** by default. Nothing is sent to Claude while `AI_LIVE_ENABLED` is not exactly `true` (ADR-013). `[FN]`
- Caps (ADR-013, owner decision of 2026-12-14): **$0.50/day** for development agents, **$0.25/day** per hotel, and **$0.25/day** across all hotels. Before each call the database reserves the worst-case cost, signed with HMAC (ADR-016). After the call it settles to the real cost. `supabase/tests/15_signed_ai_usage.sql` covers this.
- `.env.example`: placeholders only. Show the variable names, **never** the values. `[LOCAL]`
- `knowledge/security-engineer/examples/02-secret-scan/`: the secret scan before each commit. `[LOCAL]`

**Say:** "Tenant isolation is enforced in the database and in the API, not only in the screens. AI is off until the owner switches it on, and every call is reserved against a signed daily cap before it starts."

**Plan B:** [SECURITY.md](SECURITY.md) has the control table and the review log. The SQL test results are recorded as **688 checks in 17 files** (PROGRESS Phase 8) and **1,371 checks in 22 files** (PROGRESS Phase 10 final run), then **23 files** after the staff-name test 46 (PROGRESS Finalisation).

**Limits to say out loud:** RLS and the caps are tested locally, not on the hosted project (SECURITY.md "Not yet tested"). Vault on a hosted project is not verified. Concurrency of the caps was reviewed by reading code, not load-tested.

---

## 12. Section 10 — PWA and offline (0:30)

**Proves:** 23 (PWA installation), 24 (offline fallback), 35 (mobile testing, emulated).

**Show** (Chromium DevTools → Application) `[LOCAL]` with `npm run build && npm run preview`, or `[HOSTED]`
- **Manifest:** `public/manifest.webmanifest`, with the icons at the root of `public/` (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`).
- **Service worker:** `public/sw.js` caches the app shell only. It never caches `/api/*`, Supabase responses or authorised data.
- **Offline:** tick "Offline", reload. The fallback page is `public/offline.html`, and the offline banner appears.

**Say:** "The app is installable, and it works offline for the shell only. It never caches hotel data or API responses, so a stale balance cannot be shown offline."

**Plan B:** [PROGRESS.md](PROGRESS.md) Phase 7 and Phase 8 record `e2e/pwa.spec.ts` at **14 passed** in real Chromium (desktop and Pixel 7 emulation). Real iPhone and Android installs are **not verified** and are an `[OWNER]` task (DEMONSTRATION_CHECKLIST items 20–21). Install on iPhone needs HTTPS, so it needs the hosted site.

---

## 13. Section 11 — Tests and quality (0:30)

**Proves:** 10 (worked examples), 34 (browser testing), 35 (mobile emulation), 36 (security testing).

**Show** (run a command only if it is quick; otherwise show the recorded results)
- `npm test` (Vitest, mocked Supabase and Claude): recorded **596 passed** (30 files; Phase 10 final run).
- `npm run typecheck` and `npm run build`: recorded clean and built.
- `bash supabase/tests/run.sh` (after `npx supabase db reset`): recorded **22 files, 1,371 checks, 0 failed** (Phase 10 final run). Finalisation: **23 files, 0 failed** after `46_member_directory.sql` was added (Kai's run); the check total for the 23 files is in PROGRESS "Finalisation", final verification.
- `npx playwright test --trace off`: recorded **48 passed, 1 skipped of 49** (Phase 10 final run). The skip is the Google redirect.
- `python3 scripts/check_netlify_toml.py`: recorded **31 passed, 0 failed**. Re-run on 2026-12-14 by Echo.
- `python3 scripts/validate_docs.py` and `python3 scripts/check_required_files.py`: 0 broken links; 44/44 required paths. Re-run on 2026-12-14 by Echo.
- Phase 10 SQL files `41_operations_expansion.sql` (314 checks), `42_hotel_agent_ops_tools.sql` (133), `43_phase10_review_fixes.sql` (131), `44_phase10_rereview_fixes.sql` (63) and `45_phase10_final_fixes.sql` (42) are in the 1,371-check run above. The `688 checks` figure (Phase 8, 17 files) is the subset of files 01–15, 21 and 31.

**Say:** "Every number is from a recorded run. The one skipped browser test is the real Google sign-in, which needs the owner's Google credentials."

**Plan B:** The table in [PROGRESS.md](PROGRESS.md) Phase 8 lists every suite and its result. Use it if you cannot run the commands.

---

## 14. Section 12 — Close: status, limits and next steps (0:30)

**Proves:** 37 (documentation and evidence of collaboration).

**Show**
- `docs/ASSIGNMENT_CHECKLIST.md`: the status of each requirement, with the items waiting on the owner.
- `docs/ROADMAP.md`: Phase 8 is prepared and waits on deployment. Phase 9's materials are ready; the rehearsal and screenshots are open. Phase 10 (free in-app operations, ADR-017) is complete locally. Phase 11 (commercial parts) was cancelled by the owner before any code; payments, subscriptions and channel integrations stay deferred (ADR-018, Proposed).

**Say:** "Here is what works now, locally and tested. Here is what needs the owner's accounts and keys: the hosted site, the live AI calls, the GitHub token, Google sign-in and the phone installs. We have not claimed any of those as working."

---

## 15. Plan B summary

| If this fails | Show this instead | Say |
|---|---|---|
| Docker or the local stack will not start | Sections 2–3 and the recorded results in [PROGRESS.md](PROGRESS.md) | "The local stack is recorded as passing; I cannot start it right now." |
| `/api/*` does not respond (weather, hotel agents, console) | `netlify/functions/*.mts`, the recorded live tests | "The Functions host is not running in this session." |
| Claude key not set (`[KEY]`) | [AGENT_CONSOLE.md](AGENT_CONSOLE.md) and the mocked live results | "Live AI is off by design. The flow is tested with mocked Claude." |
| GitHub token not set (`[KEY]`) | The mocked live console result and the commit flow in [AGENT_CONSOLE.md](AGENT_CONSOLE.md) | "No commit was made. The commit flow is tested against a mocked GitHub." |
| No hosted site (`[HOSTED]`) | `npm run preview` locally, or `docs/DEPLOYMENT.md` | "Not deployed yet. The owner's accounts are needed." |
| Screenshots not captured (`[OWNER]`) | The Markdown interview answers | "The screenshots are pending; the saved answers are here." |
| Quinn's demo spec has no recorded run yet | The main suite results | "The demo spec has not been recorded yet; the main suite is recorded." |
| Link to `docs/evidence/local-demo/README.md` fails | The checklist | "The local demo folder is being prepared." |

---

## 16. Owner decisions and actions before a live demo

1. **Hosted or local?** A hosted demo needs the free Netlify site and Supabase project (DEPLOYMENT.md steps 2-5). Nothing has been provisioned.
2. **Live AI?** Off by default. Turning it on needs `ANTHROPIC_API_KEY`, `AI_USAGE_SIGNING_SECRET` (stored in Netlify and in Vault with `supabase/manual/set-ai-usage-signing-secret.sql`) and `AI_LIVE_ENABLED=true`. Spend is capped as above. Set a free Anthropic Console spend limit as a backstop. The owner decides.
3. **Where does the console commit go?** `main` triggers a Netlify build. A test branch does not. The owner decides, and the owner sets `GITHUB_BRANCH`.
4. **Super administrator:** the owner promotes one account, once (`promote-super-admin.sql`).
5. **Screenshots:** the owner captures the interview screenshots and the items in [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md).
6. **Secrets:** all keys go into the Netlify UI and never into chat, commits or screenshots. See [ENVIRONMENT.md](ENVIRONMENT.md).

## 17. Statements not to make

- "The app is live" or "deployed": not until the owner's site is up and `node scripts/verify_deploy.mjs <url>` has run (DEPLOYMENT.md step 11).
- "The AI answered" or "agents act": only with a key and a real call. Otherwise say the calls are mocked.
- "The commit landed on GitHub" or "the site redeployed": only after GitHub or Netlify confirms it.
- "Google sign-in works": not verified end to end.
- "It installs on iPhone and Android": not verified on real devices.
- "Every test passes": say which suite, which environment, and that it is a recorded result when that is what it is.
- "The forecast predicts revenue" or "is accurate": it is a labelled estimate, not validated against real bookings (ADR-017).
- "Every staff member is named": only members who set a display name are; others show a role and a short id.
- "Deployed" or "live": not until the owner's deploy and `node scripts/verify_deploy.mjs <url>` are recorded. Phase 10 is complete locally; say so, and do not say "deployed".
- "Payments, subscriptions or channel integrations work": they are deferred (ADR-018).
