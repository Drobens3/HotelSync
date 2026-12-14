# University Assignment Checklist

Status values: **Done** (evidence linked and verified) · **In progress** · **Not started** · **Blocked** (reason given) · **Waiting on owner**.
A requirement is marked Done only when it has evidence. Last updated: 2026-12-14, at the end of Phase 2.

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
| 14 | **Pre-build agent interviews** | **Waiting on owner** | Prompts: `docs/INTERVIEWS.md` | Owner screenshots in `docs/evidence/interviews/` | Owner runs interviews in a new session, then authorizes Phase 3 |
| 15 | Supabase authentication | Not started | Design: `docs/research/supabase.md`; examples in `knowledge/supabase-auth-engineer/` | — | Phase 3 |
| 16 | Email/password login | Not started (prototype had custom auth) | — | — | Phase 3 (Supabase) |
| 17 | Google sign-in | Not started | Setup checklist: `knowledge/supabase-auth-engineer/examples/03-google-oauth-config/` | — | Phase 3; owner configures Google Cloud |
| 18 | One authorized super administrator | Not started | Design + executed example `knowledge/supabase-auth-engineer/examples/02-promote-super-admin/` | — | Phase 3: `supabase/manual/promote-super-admin.sql` |
| 19 | Development orchestrator | Done (definition) | `.claude/agents/orchestrator.md`, skill `agent-orchestration` | Wave-planner example executed | Use in Phases 3–9 with recorded waves |
| 20 | Parallel agent execution | In progress | Phase 1 research ran 7 shell-enabled research agents in parallel (see `PROGRESS.md`); project subagents used from Phase 3 | `PROGRESS.md` records | Record waves per phase |
| 21 | Peer reviews | Not started | Process: `agent-orchestration` skill (Vera + Quinn gates) | — | Phases 3+ |
| 22 | Netlify deployment | Not started | Research: `docs/research/netlify.md`; proposed `netlify.toml` validated in `knowledge/netlify-engineer/examples/02…` | — | Phase 3/8; owner connects Netlify |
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
| 34 | Browser testing (real browsers) | In progress | Chromium Playwright runs in examples (QA, PWA, UX) | Recorded outputs | Full app e2e in Phase 8 |
| 35 | Mobile testing | In progress | Pixel 7 / iPhone 13 emulation (Chromium) in examples | Recorded outputs | Real-device checks by owner (Phase 7–8); WebKit not available in this container |
| 36 | Security testing | In progress | RLS isolation, self-promotion, prompt-injection guard, path allow-list, secret scan examples | Recorded outputs | App-level tests in Phase 8 |
| 37 | Documentation and evidence of collaboration | In progress | `docs/`, `PROGRESS.md`, `DECISIONS.md` | `scripts/validate_docs.py` | Continues every phase |
| 38 | Hotel operations agents (15) — separate runtime system | In progress | Prototype registry `backend/app/agents/registry.py` (all marked planned) | — | Phase 5: names, models, prompts, knowledge folders, runtime |
| 39 | Demo hotel data (HotelSync Grand Hotel) | In progress | Prototype seed `backend/app/cli/seed.py` (150 rooms, fictional) | Ran successfully in the prototype | Port to Supabase seed (Phase 3) |
| 40 | `netlify.toml` (mandatory path) | Not started | Validated proposal in `knowledge/netlify-engineer/examples/02-netlify-toml-validation/netlify.example.toml` | — | Phase 3 (added with the Netlify-compatible build, so an early connection doesn't deploy a broken build) |
