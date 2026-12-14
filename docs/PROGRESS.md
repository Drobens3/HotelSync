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
