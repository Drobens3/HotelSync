# University Assignment Checklist

Status values: **Done** (evidence linked and verified) · **In progress** · **Not started** · **Blocked** (reason given) · **Waiting on owner**.
A requirement is marked Done only when it has evidence. Last updated: 2026-12-14, at the end of Phase 3.

| # | Requirement | Status | Implementation file / evidence | Verification method | Remaining work |
|---|---|---|---|---|---|
| 1 | Application idea | Done | `README.md`, `CLAUDE.md` (HotelSync AI hotel PMS) | Review | — |
| 2 | Free external API selected | Done | Open-Meteo: `docs/research/open-meteo.md`, ADR-007 | Live calls recorded in `knowledge/api-integration-engineer/examples/01…03` | Integrate in app (Phase 4) |
| 3 | GitHub repository | Done | https://github.com/Drobens3/HotelSync (branch `claude/wizardly-newton-irlke2`) | `git push` confirmed by remote | Merge to `main` needs owner authorization |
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
| 14 | **Pre-build agent interviews** | **Waiting on owner** | Prompts: `docs/INTERVIEWS.md`. The owner authorized Phase 3 on 2026-12-14 | Owner screenshots in `docs/evidence/interviews/` | Owner runs the interviews and saves screenshots |
| 15 | Supabase authentication | Done (local stack) | `supabase/config.jsonc`, `src/lib/auth.tsx`, migrations `…000001_identity.sql` | `e2e/auth.spec.ts` against real GoTrue (local) | Hosted project + hardening (owner, DEPLOYMENT.md §4) |
| 16 | Email/password login | Done (local stack) | `src/routes/{Signup,Login,ResetPassword,UpdatePassword,AuthCallback}.tsx` | e2e: sign-up → Mailpit confirmation → login, wrong password, reset email | Verify on the hosted project |
| 17 | Google sign-in | In progress | Google button + PKCE redirect; provider configured via env in `supabase/config.jsonc` | Request shape tested; the redirect to Google is skipped locally (sandbox TLS), so real Google login is untested | Owner creates Google OAuth client and enables the provider in hosted Supabase |
| 18 | One authorized super administrator | Done (local stack) | `supabase/manual/promote-super-admin.sql`; `/admin` guard | `06_promote_super_admin.sql`, `e2e/security.spec.ts` (second promotion refused) | Owner runs the script once on the hosted project |
| 19 | Development orchestrator | Done (definition) | `.claude/agents/orchestrator.md`, skill `agent-orchestration` | Wave-planner example executed | Use in Phases 3–9 with recorded waves |
| 20 | Parallel agent execution | In progress | Phase 3: Ellis/Alex/Finn in parallel, then Quinn/Vera, then Ellis/Alex (`PROGRESS.md`) | Agent reports summarized in PROGRESS.md | Continue every phase |
| 21 | Peer reviews | In progress | Vera's review and re-review (`SECURITY.md`); Quinn's test review | Findings fixed and re-verified | Continue every phase |
| 22 | Netlify deployment | In progress (configured, not deployed) | `netlify.toml`, `netlify/functions/`, `docs/DEPLOYMENT.md` | Unit + live function tests; header delivery unverified until deploy | Owner connects Netlify; merge to `main` needs authorization |
| 23 | PWA installation | Not started | Manifest + service worker examples executed (Chromium) | — | Phase 7 |
| 24 | Offline fallback | Not started (example done) | `knowledge/pwa-mobile-engineer/examples/02-service-worker-offline/` | Playwright Chromium run | Phase 7 in the real app |
| 25 | Development Agent Console | Not started | Design: ADR-004/005/006; examples in `knowledge/agent-console-engineer/` | — | Phase 6 |
| 26 | Individual agent conversations (console) | Not started | Request builder example | — | Phase 6 (needs `ANTHROPIC_API_KEY`) |
| 27 | Code-change proposals | Not started (schema done) | `…/02-structured-proposal-schema` | Executed validation | Phase 6 |
| 28 | Diff previews | Not started | — | — | Phase 6 |
| 29 | Human approval | Not started (workflow example done) | `…/01-mocked-atomic-commit` | Executed against a mocked GitHub API | Phase 6 |
| 30 | GitHub commits from approved changes | Not started | Same mocked example | — | Phase 6 (needs `GITHUB_TOKEN`) |
| 31 | Automatic redeployment | Not started | — | — | Phase 6/8 (Netlify connected to `main`) |
| 32 | How It Works page | Not started | — | — | Phase 7 |
| 33 | Resources page | Not started | Verified link list exists in `docs/research/*` | — | Phase 7 |
| 34 | Browser testing (real browsers) | In progress | `e2e/*.spec.ts` (Playwright, Chromium) against the real local stack | 29 passed, 1 skipped (PROGRESS.md) | WebKit/Safari; hosted deploy |
| 35 | Mobile testing | In progress | `e2e/layout.mobile.spec.ts` (Pixel 7 emulation): tab bar, 44×44 targets, no overflow | Passed | Real devices (owner); WebKit unavailable here |
| 36 | Security testing | In progress | SQL security tests (7 files, 178 checks), `e2e/security.spec.ts`, Vera's exploit review | All passing; Vera verdict GO | Hosted config; Phase 4+ features |
| 37 | Documentation and evidence of collaboration | In progress | `docs/`, `PROGRESS.md`, `DECISIONS.md` | `scripts/validate_docs.py` | Continues every phase |
| 38 | Hotel operations agents (15) — separate runtime system | In progress | Prototype registry `backend/app/agents/registry.py` (all marked planned) | — | Phase 5: names, models, prompts, knowledge folders, runtime |
| 39 | Demo hotel data (HotelSync Grand Hotel) | Done | `private.seed_demo_property` through `create_organization(..., true)` (ADR-012) | `05_create_organization.sql`, e2e dashboard (150 rooms) | — |
| 40 | `netlify.toml` (mandatory path) | Done | `netlify.toml` | Knowledge validator 9/9, `tomllib` | Verify on the first deploy |
