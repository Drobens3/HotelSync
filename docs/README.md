# HotelSync Documentation Index

## Project status and planning
- [ROADMAP.md](ROADMAP.md) — phases and status
- [PROGRESS.md](PROGRESS.md) — per-phase reports (agents, parallel waves, handoffs, reviews, tests, commits)
- [ASSIGNMENT_CHECKLIST.md](ASSIGNMENT_CHECKLIST.md) — every university requirement with evidence
- [DECISIONS.md](DECISIONS.md) — architecture decision records (ADRs)
- [INTERVIEWS.md](INTERVIEWS.md) — **mandatory pre-build agent interview prompts**
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — 12–15 minute presenter script: timings, requirement numbers, Plan B for each hosted, key or token step
- [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md) — screenshots to capture for submission, and how to run the demo locally
- [COLLABORATION.md](COLLABORATION.md) — how the team worked in Phases 1–10: agents, waves, handoffs, reviews, corrections, interruptions
- [ENVIRONMENT.md](ENVIRONMENT.md) — environment variables and manual service setup

## Development agent team (Team A)
- [expert-roster.md](expert-roster.md) — the 15 development agents, responsibilities, skills, dependencies
- [agent-brains.md](agent-brains.md) — models, personalities, knowledge folders, alias → API model mapping
- [agent-skills-matrix.md](agent-skills-matrix.md) — generated skills matrix
- Agent files: [`../.claude/agents/`](../.claude/agents/) · Skills: [`../.claude/skills/`](../.claude/skills/) · Knowledge: [`../knowledge/`](../knowledge/)

## Research (Phase 1)
| Topic | Document | Main agent(s) |
|---|---|---|
| Existing repository review | [research/00-existing-repository-review.md](research/00-existing-repository-review.md) | Kai, Rowan |
| Claude Code subagents & skills | [research/claude-code.md](research/claude-code.md) | Atlas, Kai |
| Anthropic Claude API | [research/claude-api.md](research/claude-api.md) | Nova, Rowan |
| Open-Meteo | [research/open-meteo.md](research/open-meteo.md) | Miles |
| Netlify | [research/netlify.md](research/netlify.md) | Finn, Rowan |
| Commercial expansion (deferred, ADR-018) | [research/commercial-expansion.md](research/commercial-expansion.md) | Rowan |
| Supabase | [research/supabase.md](research/supabase.md) | Sage, Ellis |
| GitHub REST API | [research/github-rest-api.md](research/github-rest-api.md) | Nova, Vera |
| Progressive Web Apps (MDN) | [research/pwa.md](research/pwa.md) | Pip |
| Apple HIG & Liquid Glass | [research/apple-hig.md](research/apple-hig.md) | Sable, Wren |
| OWASP security | [research/owasp-security.md](research/owasp-security.md) | Vera |
| Playwright | [research/playwright.md](research/playwright.md) | Quinn |

## Application (Phase 3+)
- [ARCHITECTURE.md](ARCHITECTURE.md) — system design and contracts
- [DATABASE.md](DATABASE.md) — schema, RLS matrix, RPCs, SQL tests
- [API.md](API.md) — Netlify Functions and RPC reference
- [SECURITY.md](SECURITY.md) — controls, review log, open items
- [DEPLOYMENT.md](DEPLOYMENT.md) — Netlify and hosted Supabase setup (owner steps)
- [AI_AGENTS.md](AI_AGENTS.md) — Team B hotel operations agents (registry, tools, runtime, safety model, costs)
- [AGENT_CONSOLE.md](AGENT_CONSOLE.md) — Development Agent Console (`/agents`): flow, approval, commit, limits
- Phase 10 operations expansion (free, in-app; ADR-017): work orders, inventory, shifts, forecast and reports are described in [DATABASE.md](DATABASE.md) "Operations expansion", [AI_AGENTS.md](AI_AGENTS.md) "Phase 10 operations tools" and [ARCHITECTURE.md](ARCHITECTURE.md) §10. Deferred payments, subscriptions and channels: [DECISIONS.md](DECISIONS.md) ADR-018

## Evidence
- [evidence/interviews/](evidence/interviews/) — saved pre-build interview answers (Rowan, Miles, Vera, Pip, Ellis)
- [evidence/local-demo/README.md](evidence/local-demo/README.md) — local screenshots index (Phase 9; the Phase 10 operations screens have no captures yet)

## Validation scripts
- `python3 scripts/validate_agents.py` — agents, skills and knowledge folder structure
- `python3 scripts/build_skills_matrix.py [--check]` — regenerate or verify the skills matrix
- `python3 scripts/run_knowledge_examples.py [agent-id]` — run the worked examples and record real results
- `python3 scripts/validate_docs.py [--external]` — internal Markdown links
- `python3 scripts/check_required_files.py` — required assignment paths
- `python3 scripts/validate_hotel_agents.py` — Team B registry, tools and prompts against the SQL signatures
- `python3 scripts/check_netlify_toml.py` — CSP, header and redirect rules in `netlify.toml`
- `node scripts/verify_deploy.mjs <url>` — read-only post-deploy smoke check (run after the owner's deploy)
- `knowledge/security-engineer/examples/02-secret-scan/secret_scan.py` — secret scan before committing
