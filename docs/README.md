# HotelSync Documentation Index

## Project status and planning
- [ROADMAP.md](ROADMAP.md) — phases and status
- [PROGRESS.md](PROGRESS.md) — per-phase reports (agents, parallel waves, handoffs, reviews, tests, commits)
- [ASSIGNMENT_CHECKLIST.md](ASSIGNMENT_CHECKLIST.md) — every university requirement with evidence
- [DECISIONS.md](DECISIONS.md) — architecture decision records (ADRs)
- [INTERVIEWS.md](INTERVIEWS.md) — **mandatory pre-build agent interview prompts**
- [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md) — screenshots to capture for submission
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

## Planned documents
- [AI_AGENTS.md](AI_AGENTS.md) — Team B hotel operations agents (registry, tools, runtime design, costs)

## Validation scripts
- `python3 scripts/validate_agents.py` — agents, skills and knowledge folder structure
- `python3 scripts/build_skills_matrix.py [--check]` — regenerate or verify the skills matrix
- `python3 scripts/run_knowledge_examples.py [agent-id]` — run the worked examples and record real results
- `python3 scripts/validate_docs.py [--external]` — internal Markdown links
- `python3 scripts/check_required_files.py` — required assignment paths
- `knowledge/security-engineer/examples/02-secret-scan/secret_scan.py` — secret scan before committing
