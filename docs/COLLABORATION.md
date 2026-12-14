# Team Collaboration Summary — Phases 1–10

**Prepared by:** Echo (documentation-validator), Phases 9 and 10 · **Date:** 2026-12-14 · **Scope:** how the team worked across Phases 1–10. Phase 10 is **complete locally (not deployed)**, and its record is the WIP commit history plus the Phase 10 report in PROGRESS.md. The Phase 10 commit is recorded by `git log` on main.

**Rule for this document:** every statement comes from [PROGRESS.md](PROGRESS.md), [DECISIONS.md](DECISIONS.md) or [SECURITY.md](SECURITY.md). Each phase links to the section it came from. Where a source is silent, this document says so. Nothing has been added from memory. Commit hashes were checked to exist in the repository on 2026-12-14.

---

## 1. Who ran, and where the record is

| Agent | Role | Recorded runs (source) |
|---|---|---|
| Kai (`orchestrator`) | Orchestrator; also ran as main session | Phases 1–10: planning, waves, fixes, WIP commits, reports ([PROGRESS.md](PROGRESS.md) each phase). Phase 10: review-fix integration, the final verification run (all suites), Quinn's bug fix on `/reports` (merged nested scroll regions), WIP commits, Phase 10 report |
| Atlas (`agent-builder`) | Agent definitions; hotel agent definitions | Phase 2 (applied as main session); Phase 4–7 wave 1 (hotel agent definitions and validator) |
| Rowan (`software-architect`) | Architecture | Phase 4–7 interview ([INTERVIEWS.md](INTERVIEWS.md) §1); Phase 1 research consolidation (main session); Phase 10 wave 1: ADR-017/018, commercial research, ARCHITECTURE §10, reconciliation of ADR-017 with the built migration |
| Miles (`api-integration-engineer`) | Open-Meteo | Phase 4–7 interview and wave 1 (weather) |
| Vera (`security-engineer`) | Security gate | Phase 3 review and re-review; Phase 4–7 review; Phase 8 review and re-review ([SECURITY.md](SECURITY.md) review log). Phase 10: first pass on the backend and agent tools, then three re-reviews; final verdict GO for Phase 10. Findings P10-* are logged in [SECURITY.md](SECURITY.md) "Phase 10 findings and status" |
| Nova (`agent-console-engineer`) | Development Agent Console | Phase 4–7 wave 1; Phase 8 waves 1 and 3 |
| Pip (`pwa-mobile-engineer`) | PWA and public pages | Phase 4–7 interview and wave 1 |
| Ellis (`database-engineer`) | Database and RLS | Phase 3 waves 1 and 3; Phase 4–7 interview and wave 1; Phase 10 wave 1 (operations migration and 41 SQL checks, commit `d88f998`) |
| Alex (`full-stack-engineer`) | SPA and screens | Phase 3 waves 1 and 3; Phase 4–7 wave 2 (screens; hit the usage limit); Phase 10 wave 2 (operations screens; hotel-agent operations tools and migration 42) |
| Finn (`netlify-engineer`) | Netlify configuration and functions | Phase 3 wave 1; Phase 8 waves 1 and 3 |
| Quinn (`qa-engineer`) | End-to-end suite and QA | Phase 3 wave 2 (review found axe violations); Phase 9 demo suite (`e2e/demo.spec.ts`, local screenshots). Phase 10: verification wave; a bug fix (keyboard-focusable table scroll region). Final numbers are in PROGRESS Phase 10 (the final run was executed by Kai) |
| Sable, Wren (designers) | Design | **No separate run recorded.** Phase 3: "Alex applied their skills" ([PROGRESS.md](PROGRESS.md) Phase 3, "Agents, waves and handoffs") |
| Sage (`supabase-auth-engineer`) | Supabase Auth | **No wave is recorded as run by Sage.** Phase 1 lists her as a handoff target only |
| Echo (`documentation-validator`) | Documentation checks | Phase 9 and Phase 10 documentation work and validator runs (this summary, the checklist, the demo script). **No phase report records an Echo run before Phase 9.** Validators were run by Kai before that ([PROGRESS.md](PROGRESS.md) Phase 2 "Validation results"). Phase 10: final documentation check and the validator runs recorded in PROGRESS Phase 10 |
| Second full-stack engineer | Hotel agent runtime | Phase 4–7 wave 2 (hit the usage limit) |

Phases 1 and 2 ran without the project's named agents. The named agents were created in Phase 2, and Claude Code loads project subagents at session start, so they were first invoked in Phase 3 ([PROGRESS.md](PROGRESS.md), Timeline note and Phase 2 "Agents involved").

---

## 2. Phase by phase

### Phase 1 — Research and repository review
- **Work:** repository review by the main session, then research on ten topics.
- **Parallel waves:** wave 2 ran seven general-purpose research subagents in parallel (Netlify, Supabase, GitHub REST, Open-Meteo, PWA, OWASP, Playwright). Three more (Claude Code, Claude API, Apple HIG) ran alongside them. These were built-in subagent types, not project agents ([PROGRESS.md](PROGRESS.md) Phase 1, "Agents and parallel execution").
- **Handoffs recorded:** Open-Meteo to Miles; Netlify limits to Rowan and Finn; Supabase auth/RLS to Sage and Ellis; GitHub Git Data API to Nova and Vera; contrast to Sable ([PROGRESS.md](PROGRESS.md) Phase 1, "Handoffs").
- **Peer review:** none possible. The main session cross-checked the reports against fetched sources ([PROGRESS.md](PROGRESS.md) Phase 1, "Peer review").
- **Decisions:** ADR-001 to ADR-009 ([DECISIONS.md](DECISIONS.md)).

### Phase 2 — Development agent team
- **Work:** the main session generated the 15 agent files, 24 skills and 15 knowledge folders with scripts, acting as Atlas and Kai. Project subagents were not invoked ([PROGRESS.md](PROGRESS.md) Phase 2, "Agents involved").
- **Review:** automated validators and a secret scan. Human review was left to the interview session ([PROGRESS.md](PROGRESS.md) Phase 2, "Peer review").
- **Outcome:** the first run had 3 failures (two Open-Meteo network timeouts and a link check run before all docs existed). The final run had 31 passed, 0 failed and 5 non-executable, with the Open-Meteo examples passing on retry ([PROGRESS.md](PROGRESS.md) Phase 2, "Worked examples").

### Phase 3 — Application foundation
- **Waves** ([PROGRESS.md](PROGRESS.md) Phase 3, "Agents, waves and handoffs"):
  - Wave 0: Kai, scaffold and the architecture contract.
  - Wave 1, in parallel: Ellis (database), Alex (SPA), Finn (Netlify). Handoffs: Alex's interface needs to Ellis; Finn's CSP constraint to Alex.
  - Wave 2, in parallel: Quinn (end-to-end suite), Vera (security review). Findings went to Ellis, Alex and Kai.
  - Wave 3, in parallel: Ellis and Alex fixed the findings.
  - Wave 4: Vera re-reviewed; verdict GO.
- **Interruption:** the first wave-1 launch failed on an API usage limit before any files were written. It was relaunched after the reset.
- **Reviews:**
  - Vera's first review: approved with conditions (0 critical, 0 high, 3 medium, 5 low or informational). Her re-review: GO, with 6 of 8 findings resolved. Finding #1 was partly resolved and moved to Phase 4 ([SECURITY.md](SECURITY.md) review log).
  - Quinn's run found two serious axe violations on the login and sign-up pages, and a test-ordering problem, all fixed.
  - Finn's live test found a tampered token that returned 500 instead of 401, fixed.
- **Work in progress:** two WIP commits (`7218d4d`, `3e1acab`) were pushed because a repository hook requires pushed work. The verified commits follow them ([PROGRESS.md](PROGRESS.md) Phase 3, "Commits").

### Phases 4–7 — Core hotel management, hotel agents, console, PWA
The owner asked for speed, so these four phases ran as one programme ([PROGRESS.md](PROGRESS.md), "Phases 4–7", opening note).
- **Wave 0, in parallel:** five interviews (Rowan, Miles, Vera, Pip, Ellis). Two answers on guest personal data led to ADR-014, after the owner answered "no" ([PROGRESS.md](PROGRESS.md) "Agents, waves and handoffs"; [DECISIONS.md](DECISIONS.md) ADR-014).
- **Wave 1, in parallel:** Ellis (database workflows, folios, PII lockdown), Miles (Open-Meteo), Pip (PWA and public pages), Atlas (hotel agent definitions and validator), Nova (Development Agent Console). Handoffs: Ellis's RPC signatures to Atlas and Alex; the usage recorder to Nova and the runtime.
- **Wave 2, in parallel:** Alex (Phase 4 screens) and a second full-stack engineer (hotel agent runtime). **Both hit the 5-hour subagent usage limit** before finishing.
- **Wave 3:** Kai saved the partial work as labelled WIP commits, verified it, fixed five failing runtime unit tests (two handler bugs), and wrote the `/hotel-agents` UI and its tests.
- **Wave 4:** Vera's security review: GO with conditions (0 critical, 0 high, 5 medium, 8 low or informational) ([SECURITY.md](SECURITY.md), "Phases 4–7 findings and status").
- **Corrections made by Kai after agent work** ([PROGRESS.md](PROGRESS.md) Phases 4–7, "Peer reviews"):
  - ADR-004 script and path names corrected.
  - ADR-015 recorded usage twice; corrected.
  - The Management persona name clashed with Team A's Atlas; renamed to Morgan.
  - Proposal database errors returned 500; now typed errors.
  - Expired proposals were still offered for approval; fixed.
- **Fixed after Vera's review:** M1 (identical money proposals), M3 (audit log hidden from housekeeping and viewer), L1, L2 and L8. M2 was mitigated; M4 and M5 became owner decisions ([SECURITY.md](SECURITY.md)).
- **Owner decision on merging:** "yes merge to main". `main` was fast-forwarded from `5db9b69` to `b4f275e` ([DECISIONS.md](DECISIONS.md) ADR-008).
- **Usage-limit interruptions:** two. Work was committed as WIP: `05c3449`, `d5bf508`, `b6255c0`, `0bd18f9`, `b3c1162` ([PROGRESS.md](PROGRESS.md) Phases 4–7, "Agents, waves and handoffs").

### Phase 8 — Cost controls, hardening and deployment preparation
- **Waves** ([PROGRESS.md](PROGRESS.md) Phase 8, "Agents, waves and handoffs"):
  - Wave 1, in parallel: Kai (signed usage, live switch and caps), Nova (console content checks), Finn (CSP, deploy checks, free-tier docs).
  - Wave 2: Vera's security gate. GO with conditions C1–C3.
  - Wave 3, in parallel: Kai (reserve-then-settle; data-only landing features), Nova (tokenizer hardening), Finn (pinned CSP and JWT role detection).
  - Vera's re-review: GO with condition C4. The PROGRESS report labels this "wave 4", which the wave table does not show.
- **Vera's findings and their fixes** ([SECURITY.md](SECURITY.md), "Phase 8 findings and status"):
  - F1 (medium): console-editable TSX could be bypassed by two proofs-of-concept. Fixed by making landing text data and adding Nova's tokenizer pass.
  - F2 (medium): spend could go unrecorded at the rate limit. Fixed by reserve-then-settle (ADR-016).
  - F3 (low): CSP allowed any Supabase project. Fixed with a build-time pin.
  - F4 (low): an unsigned spend query. Dropped.
  - F5 (low): the 3-characters-per-token estimate. Accepted and documented.
  - F6 (low): the owner's secret paste into the SQL Editor. Mitigated with instructions.
  - F7 (info or low): JWT role check. Fixed.
  - F8 (medium, from re-review): an allow-listed test file would run under `npm test`. Fixed by Kai in the same push.
- **Interruptions:** usage-limit and stop-hook interruptions. Work was pushed as WIP to the feature branch: `419b367`, `c38a9c9`, `2d3a3d4`, `cfe7ce1` ([PROGRESS.md](PROGRESS.md) Phase 8, "Agents, waves and handoffs").
- **Residual risk accepted:** R1, static checks are not a sandbox. Console-editable TSX is never bundled or run ([SECURITY.md](SECURITY.md)).

### Phase 9 — University demonstration (in progress)
- Documentation work by Echo: this summary, the presenter script ([DEMO_SCRIPT.md](DEMO_SCRIPT.md)), the checklist update and the assignment audit ([ASSIGNMENT_CHECKLIST.md](ASSIGNMENT_CHECKLIST.md)).
- Quinn is adding an end-to-end demo spec (`e2e/demo.spec.ts`, `playwright.demo.config.ts`) and local screenshots (`docs/evidence/local-demo/`, 13 PNG files). When this summary was checked these were uncommitted, and `docs/evidence/local-demo/README.md` did not yet exist. No run is recorded for them in PROGRESS.md yet.

---

### Phase 9 — University demonstration materials
- **Wave 1 (parallel):**
  - **Quinn** built the local Functions host, the 12-test demo suite and 13 real local screenshots.
  - **Echo** wrote the presenter script and this summary, and audited the checklist.
- **Wave 2:** **Kai** fixed what they found:
  - test files that Netlify would have deployed as functions;
  - a misleading console AI message;
  - cramped mobile weather tiles;
  - a cross-run SQL test;
  - stale docs and examples.

  He then recaptured the screenshots.
- **Wave 3:** **Vera** gave GO, with two low items that Kai fixed: an exact-hostname guard for test SQL, and a malformed-URL crash in the local host.
- Source: [PROGRESS.md](PROGRESS.md#phase-9--university-demonstration-materials).

### Phase 10 — Operations expansion, free in-app (complete locally, not deployed)
- **Scope decision (owner):** "Free in-app features" only, with no new external service, secret or paid resource ([DECISIONS.md](DECISIONS.md) ADR-017). Payments, subscriptions and channel integrations are deferred and stay **Proposed** (ADR-018).
- **Wave 1:** Rowan (ADR-017/018, commercial research, ARCHITECTURE §10) and Ellis (the operations migration and 41 SQL checks). Rowan then reconciled ADR-017 with the migration as built ([PROGRESS.md](PROGRESS.md#phase-10--operations-expansion-free-in-app-and-commercial-deferrals), "Agents, waves and handoffs").
- **Wave 2, two tasks in parallel:** the operations screens (`/maintenance`, `/inventory`, `/shifts`, `/reports`) and the hotel-agent operations tools with migration 42. The orchestrator's brief names Alex for both. The commit messages name no agent, so this split is not checked against the repository.
- **Review rounds (Vera, four passes, all in the [SECURITY.md](SECURITY.md) review log):**
  1. First pass (backend and agent tools): GO with conditions. No critical, high or medium findings; six lows (P10-L1 to L6) and one info (P10-I1).
  2. Re-review (fixes for L1–L5 and I1, and the Phase 10 UI): GO with conditions. New lows P10-F1 to F3.
  3. Final re-check (F1–F3): GO with conditions. New lows P10-R1 (a regression) and P10-R2.
  4. Final check of migration `20261220000005` (R1, R2, I-1): **GO for Phase 10**. Residuals N1 (low, documented) and N2 (info, fails closed).
  - The fix waves between these passes are not numbered and their owners are not named in the repository record. The fixes are in migrations `20261220000003`, `20261220000004` and `20261220000005`, and tests 43, 44 and 45. Finding-by-finding status: [SECURITY.md](SECURITY.md) "Phase 10 findings and status".
  - L6 (guest details in free text) is a documented limitation ([PROGRESS.md](PROGRESS.md#phase-10--operations-expansion-free-in-app-and-commercial-deferrals), "Known limitations").
- **Verification:** Quinn's verification wave found a bug: a table scroll region could not be reached by keyboard. Quinn fixed it. Kai then merged the nested scroll regions on `/reports` into one region (the repository has a WIP commit titled "single scroll region for report tables", `ea4d932`, but its authorship of this change is not recorded). Kai's final run, on the final code, is recorded in PROGRESS Phase 10 (22 SQL files, 1,371 checks; Vitest 596; Playwright 48 passed, 1 skipped of 49; PWA 14; demo 12).
- **Still open:** the owner's decision on staff names (a same-organization member-directory RPC, or the short ids as now); screenshots of the four screens; the hosted deploy (Phase 8). ADR-018 remains Proposed and deferred.
- **Record:** WIP commits `47a4d1f` to `5563b41` (some labelled "incomplete"), then the review-fix and verification commits, and the Phase 10 report. The Phase 10 commit is recorded by `git log` on main. The WIP commits and PROGRESS.md are the record of unfinished states. No interruption is recorded for Phase 10 in PROGRESS.md or the commit messages.

---

## 3. Review gates

| Gate | Who | Scope | Evidence |
|---|---|---|---|
| Security | Vera | Auth, RLS, secrets, AI tools, console | Phase 3, 4–7, 8 reviews and re-reviews in [SECURITY.md](SECURITY.md). Phase 10: four passes (first pass, three re-reviews), final verdict GO for Phase 10, findings logged in SECURITY.md "Phase 10 findings and status" |
| QA | Quinn | End-to-end and accessibility tests | Phase 3 wave 2 ([PROGRESS.md](PROGRESS.md) Phase 3); Phase 9 demo suite. **No Quinn review is recorded for Phases 4–8**. Phase 10: verification wave and a bug fix (keyboard-focusable table scroll region) |
| Documentation | Echo | Links, required files, checklist | Validators run by Kai in Phases 2–8. Echo's documentation reviews are recorded for Phase 9 and Phase 10 (final Phase 10 check recorded in PROGRESS Phase 10) |
| Owner | Project owner | Merges, spend, decisions | ADR-002, ADR-008, ADR-013, ADR-014, ADR-016 ([DECISIONS.md](DECISIONS.md)) |

---

## 4. Summary of the collaboration pattern

- **Parallel waves:** Phase 1 (2 waves), Phase 3 (3 waves of 2–3 agents), Phases 4–7 (interview wave of 5, build wave of 5, then 2), Phase 8 (2 waves of 3), Phase 10 (Wave 1: 2 agents; Wave 2: two tasks in parallel; then the Vera review rounds and fix waves, and Quinn's verification wave). Sources: the phase sections of [PROGRESS.md](PROGRESS.md).
- **Handoffs:** recorded in the "Handoff" column of each phase's wave table, and in the Phase 1 "Handoffs" list.
- **Gates:** Vera reviewed every phase from 3 onwards; each finding was tracked by ID in [SECURITY.md](SECURITY.md).
- **Interruptions:** the usage limit stopped work in Phase 3 (before any files were written), in Phases 4–7 (twice), and in Phase 8 (stop-hook and usage-limit interruptions). Each unfinished state was committed as a labelled WIP commit and then verified in a later commit.
- **Corrections:** recorded in each phase's "Peer reviews" section, as listed above.

## 5. Known gaps in the record

- **Echo** has no recorded run before Phase 9.
- **Sable, Wren and Sage** have no recorded separate run (see table in section 1).
- **Quinn** has no recorded review after Phase 3.
- **Phase 8 wave numbering:** the re-review is called wave 4 in the review section, but the wave table lists three waves.
- **Hash of the commit that carries the Phase 8 report:** PROGRESS.md does not record it. The remote-tracking ref `origin/main` in this clone points at `edf44a5` (`Fix Vera F8 (C4) and complete the Phase 8 report`), which contains `b4f275e`. This was checked with `git` only, not against the GitHub API.
- **Interview answers were written during the build** (Rowan's after Phase 3), so they describe the state at the time ([INTERVIEWS.md](INTERVIEWS.md)).
- **Phase 10 review record:** Vera's Phase 10 findings are logged in [SECURITY.md](SECURITY.md) "Phase 10 findings and status" under `P10-` IDs, so they do not clash with the Phases 4–7 item L6 (a different finding). The fix waves between Vera's passes are not numbered in the repository, and their owners are not named.
- **Phase 10 verification:** the final numbers in PROGRESS Phase 10 come from Kai's run on the final code (local stack, live AI off, Claude and GitHub mocked). The Wave 2 counts (294 and 131 checks) were superseded by the final counts (314 and 133).
- **Phase 10 commit:** the Phase 10 work is in the feature-branch history and is to land on main as a fast-forward. For the Phase 10 commit, see `git log` on main. No hash is recorded in this document.
- **Staff labels:** the operations screens show a role and a short user id, because co-workers' profiles are not readable. The owner has not yet decided on a same-organization member-directory RPC.
