# University Assignment Checklist

Status values: **Done** (evidence linked and verified) · **In progress** · **Not started** · **Blocked** (reason given) · **Waiting on owner**.
A requirement is marked Done only when it has evidence. Last updated: 2026-12-14, at the end of Phase 8 preparation (deployment itself waits on the owner's accounts).

| # | Requirement | Status | Implementation file / evidence | Verification method | Remaining work |
|---|---|---|---|---|---|
| 1 | Application idea | Done | `README.md`, `CLAUDE.md` (HotelSync AI hotel PMS) | Review | — |
| 2 | Free external API selected | Done | Open-Meteo: `docs/research/open-meteo.md`, ADR-007; in the app: `netlify/functions/weather.mts`, `src/components/WeatherCard.tsx` (with attribution) | `live-weather.mts`, `live-weather-e2e.mts` against the real API (PASSED); unit tests mocked | — |
| 3 | GitHub repository | Done | https://github.com/Drobens3/HotelSync: `main` (merged with the owner's authorization on 2026-12-14) and the development branch `claude/wizardly-newton-irlke2` | GitHub API shows `main` at `b4f275e` | — |
| 4 | Claude Code used for development | Done | Commit trailers and session link in git history | `git log` | — |
| 5 | Official documentation research | Done | `docs/research/*.md` (10 topics + repo review) | Each doc lists sources, date, findings, limitations, blockers | Partial blockers listed in each doc (e.g. some OWASP detail pages) |
| 6 | Development expert roster | Done | `docs/expert-roster.md` | `scripts/validate_agents.py` (consistent IDs) | — |
| 7 | Claude Code agent files (15) | Done | `.claude/agents/*.md` | `python3 scripts/validate_agents.py` → "OK — all checks passed" | Owner verifies they load in a new session |
| 8 | Shared skills (≥24) | Done | `.claude/skills/*/SKILL.md` (24) | Validator checks frontmatter and that every skill is assigned | — |
| 9 | Individual knowledge folders | Done | `knowledge/<agent-id>/` (README, docs/, examples/) × 15 | Validator checks structure | Keep notes current |
| 10 | Tested worked examples | Done | 36 examples; executable ones record real output + PASSED/FAILED | `python3 scripts/run_knowledge_examples.py` | Re-run when environments change |
| 11 | Agent models assigned | Done | `model:` in agent files; `docs/agent-brains.md` | Validator (allowed aliases) | Re-verify model IDs before Phase 6 |
| 12 | Agent personalities and names | Done | Agent files, `docs/agent-brains.md` | Review | — |
| 13 | Agent-brains documentation | Done | `docs/agent-brains.md` (alias → API model ID mapping) | Review | — |
| 14 | **Pre-build agent interviews** | In progress (screenshots: waiting on owner) | Prompts: `docs/INTERVIEWS.md`. The answers of Rowan, Miles, Vera, Pip and Ellis are saved in `docs/evidence/interviews/`; the owner's "no" on PII became ADR-014 | Real subagent runs, saved verbatim | Owner captures screenshots of the conversation |
| 15 | Supabase authentication | Done (local stack) | `supabase/config.jsonc`, `src/lib/auth.tsx`, migrations `…000001_identity.sql` | `e2e/auth.spec.ts` against real GoTrue (local) | Hosted project + hardening (owner, DEPLOYMENT.md §4) |
| 16 | Email/password login | Done (local stack) | `src/routes/{Signup,Login,ResetPassword,UpdatePassword,AuthCallback}.tsx` | e2e: sign-up → Mailpit confirmation → login, wrong password, reset email | Verify on the hosted project |
| 17 | Google sign-in | In progress | Google button + PKCE redirect; provider configured via env in `supabase/config.jsonc` | Request shape tested; the redirect to Google is skipped locally (sandbox TLS), so real Google login is untested | Owner creates Google OAuth client and enables the provider in hosted Supabase |
| 18 | One authorized super administrator | Done (local stack) | `supabase/manual/promote-super-admin.sql`; `/admin` guard | `06_promote_super_admin.sql`, `e2e/security.spec.ts` (second promotion refused) | Owner runs the script once on the hosted project |
| 19 | Development orchestrator | Done (definition) | `.claude/agents/orchestrator.md`, skill `agent-orchestration` | Wave-planner example executed | Use in Phases 3–9 with recorded waves |
| 20 | Parallel agent execution | Done | Phase 3 waves; Phases 4–7: 5 interviews in parallel, then Ellis/Miles/Pip/Atlas/Nova in parallel, then two full-stack agents (`PROGRESS.md`) | Agent reports summarized in PROGRESS.md | Continue in Phases 8–9 |
| 21 | Peer reviews | In progress | Vera's Phase 3 review and re-review (GO); Vera's Phase 4–7 review: GO with conditions; fixes in `SECURITY.md`; Quinn's test review; validators that cross-check agent tools against SQL | Findings fixed and re-verified | Re-review after any fixes |
| 22 | Netlify deployment | Waiting on owner (configured, not deployed) | `netlify.toml`, `netlify/functions/`, `docs/DEPLOYMENT.md` (§10 free-tier limits, §11 verification), `scripts/check_netlify_toml.py`, `scripts/verify_deploy.mjs` | Unit + live function tests; `check_netlify_toml.py` 27 rules passed; header delivery unverified until deploy | Owner creates the free Netlify site from `main` and sets the variables; then `node scripts/verify_deploy.mjs <url>` |
| 23 | PWA installation | Done (Chromium) | `public/manifest.webmanifest`, `public/sw.js`, icons; install guidance on How It Works | `e2e/pwa.spec.ts`: manifest installable, SW controls the page (14 passed) | Real iPhone/Android install by the owner |
| 24 | Offline fallback | Done | `public/offline.html`, cached app shell, `OfflineBanner` | `e2e/pwa.spec.ts` offline tests (Chromium desktop + Pixel 7) | — |
| 25 | Development Agent Console | Done (local; Claude/GitHub mocked) | `/agents` (`src/routes/AgentsConsole.tsx`), `netlify/functions/dev-*.mts`, `docs/AGENT_CONSOLE.md` | `21_dev_console.sql`, unit tests, `live-dev-console.mts` (PASSED) | Owner sets `ANTHROPIC_API_KEY` + `GITHUB_TOKEN` in Netlify |
| 26 | Individual agent conversations (console) | Done (mocked Claude) | One chat per agent, loading its instructions, knowledge and skills | `AgentsConsole.test.tsx`, live script with mocked Claude | Real call after the key is set |
| 27 | Code-change proposals | Done | Structured proposals with the path allow-list | Unit + SQL tests | — |
| 28 | Diff previews | Done | Unified diff against the GitHub base in the console | `AgentsConsole.test.tsx` | — |
| 29 | Human approval | Done | Approval by exact hash; single use; expires (SQL) | `21_dev_console.sql`, live script (replay refused) | — |
| 30 | GitHub commits from approved changes | Done (mocked GitHub) | Atomic Git Data API commit, fast-forward only | Live script against a mocked GitHub API | Real commit after the owner sets `GITHUB_TOKEN` |
| 31 | Automatic redeployment | Waiting on owner | A commit to the production branch triggers a Netlify build; the console shows deploy status when configured | — | Owner connects Netlify to the repository |
| 32 | How It Works page | Done | `src/routes/HowItWorks.tsx` (`/how-it-works`) | `e2e/a11y.spec.ts` (renders, 0 axe violations) | — |
| 33 | Resources page | Done | `src/routes/Resources.tsx` (`/resources`), official links from `docs/research/*` | `e2e/a11y.spec.ts` (Open-Meteo link, 0 axe violations) | — |
| 34 | Browser testing (real browsers) | Done (Chromium) | `e2e/*.spec.ts` against the real local stack | 40 passed, 1 skipped; PWA 14 passed (PROGRESS.md) | WebKit/Safari; hosted deploy |
| 35 | Mobile testing | Done (emulation) | Pixel 7 emulation in the main and PWA suites | Passed | Real devices (owner) |
| 36 | Security testing | Done (local) | 17 SQL test files (688 checks, including `15_signed_ai_usage.sql`), `e2e/security.spec.ts`, `operations.spec.ts` (housekeeping without PII), `live-hotel-agents.mts` (prompt injection, role, hash, replay), Vera's reviews | All passing | Hosted configuration |
| 37 | Documentation and evidence of collaboration | In progress | `docs/`, `PROGRESS.md`, `DECISIONS.md` | `scripts/validate_docs.py` | Continues every phase |
| 38 | Hotel operations agents (15) — separate runtime system | Done (local; Claude mocked) | `hotel-agents/` (registry, tools, prompts), `knowledge/hotel/`, runtime `netlify/lib/hotelAgents/`, UI `/hotel-agents`, `docs/AI_AGENTS.md` | `validate_hotel_agents.py`, `31_hotel_agents.sql`, unit tests, `live-hotel-agents.mts` 21/21 (includes reserve/settle usage and the live-AI switch) | Real Claude calls after the owner sets the key |
| 39 | Demo hotel data (HotelSync Grand Hotel) | Done | `private.seed_demo_property` through `create_organization(..., true)` (ADR-012) | `05_create_organization.sql`, e2e dashboard (150 rooms) | — |
| 40 | `netlify.toml` (mandatory path) | Done | `netlify.toml` | Knowledge validator 9/9, `tomllib` | Verify on the first deploy |
