# HotelSync

**An AI-first, multi-tenant hotel property management system, built by a team of 15 specialized Claude Code development agents.**

HotelSync is both a hotel PMS designed to become a commercial SaaS product and a university assignment that demonstrates:
- a free external API ([Open-Meteo](https://open-meteo.com/));
- GitHub;
- Claude Code with a documented, interviewed team of AI development agents.

> **Status:** Phases 1–7 are complete and tested against a local Supabase stack:
> - the foundation;
> - reservations, front desk, folios and housekeeping;
> - Open-Meteo weather;
> - the 15 hotel operations agents with human approval;
> - the Development Agent Console;
> - the PWA and the public pages.
>
> Phase 8 (cost controls, hardening and deployment preparation) is done. Phase 9 (the university demonstration) has its materials ready; the presenter script is [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). Phase 10 (free in-app operations: work orders, inventory, shifts, forecast, reports, staff names) is complete locally. Phase 11 (commercial payments and channels) was cancelled by the owner before any code; see [docs/DECISIONS.md](docs/DECISIONS.md) ADR-018.
>
> **It is not deployed yet.** The hosted site waits on the owner's free Netlify and Supabase accounts; the steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Claude and GitHub have been exercised only with mocks until the owner sets the keys in Netlify. See [docs/PROGRESS.md](docs/PROGRESS.md).

## What's here
| Path | Contents |
|---|---|
| [`.claude/agents/`](.claude/agents/) | 15 Claude Code development subagents (names, personalities, models, tools, rules) |
| [`.claude/skills/`](.claude/skills/) | 24 shared skills |
| [`knowledge/`](knowledge/) | One knowledge folder per agent: research notes + executed worked examples |
| [`docs/`](docs/README.md) | Research, decisions, roster, agent brains, skills matrix, roadmap, progress, assignment checklist, presenter script ([DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)), collaboration summary ([COLLABORATION.md](docs/COLLABORATION.md)) |
| [`scripts/`](scripts/) | Validators and the example runner |
| `backend/`, `frontend/` | Phase 0 prototype (FastAPI + Next.js), kept as a reference (ADR-001) |

## Planned product
- **Hotel operations:** reservations, front desk, rooms, guests, housekeeping and billing.
- **Hotel operations AI agents:** 15 agents with approvals and audit logs.
- **Security and access:** Supabase auth (email/password + Google) with tenant isolation through RLS.
- **Weather:** Open-Meteo weather for each property.
- **Mobile:** installable PWA with offline fallback.
- **Development Agent Console:** super_admin only. Agents propose code changes; a human approves them; then the change is committed to GitHub and redeployed on Netlify.

See [docs/ROADMAP.md](docs/ROADMAP.md).

## Run locally
```bash
npm ci
export DO_NOT_TRACK=1
npx supabase start -x realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta   # needs Docker
scripts/local-env.sh        # writes the git-ignored .env.local
npm run dev                 # http://127.0.0.1:5173
```
Local sign-up confirmation emails arrive in Mailpit at http://127.0.0.1:54324.

`npm run dev` serves the single-page app only. The `/api/*` Functions (weather, hotel agents, development console) need a Functions host. The local Functions host is `npm run build && node scripts/dev-functions.mjs` (add `NODE_USE_ENV_PROXY=1` behind a proxy), at http://127.0.0.1:8888. Its limits are in [docs/DEMONSTRATION_CHECKLIST.md](docs/DEMONSTRATION_CHECKLIST.md) ("Running the demo locally").

## Tests
```bash
npx supabase db reset && bash supabase/tests/run.sh   # SQL security tests
npm test && npm run typecheck && npm run build
npx playwright test --trace off                      # end-to-end tests against the local stack
```

## Verify the agent team
```bash
python3 scripts/validate_agents.py
python3 scripts/build_skills_matrix.py --check
python3 scripts/run_knowledge_examples.py
python3 scripts/validate_docs.py
```

## Configuration
Copy `.env.example` to `.env` for local work and fill in real values **locally only**. Never commit secrets. Service setup is described in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md).

## Attribution
Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). The demo hotel "HotelSync Grand Hotel" and all of its demo data are fictional.
