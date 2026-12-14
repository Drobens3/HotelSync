# CLAUDE.md — HotelSync project guide for Claude Code

## What this project is
HotelSync is an AI-first, multi-tenant hotel property management system (PMS). It has two purposes, and both are mandatory:
1. **A functional hotel PMS** that can grow into a commercial SaaS product.
2. **A university assignment.** It has to show a free external API (Open-Meteo), GitHub and Claude Code, and a team of 15 specialized Claude Code subagents with skills, knowledge and tested examples. It also has to show documented collaboration and pre-build interviews.

Demo property: **HotelSync Grand Hotel** (fictional; demo data only, never real guest data).

## Current phase
- **Phases 1–10 and the finalisation are complete locally and on `main`:**
  - research and the development agent team;
  - the application foundation;
  - core hotel management;
  - the hotel operations agents;
  - the Development Agent Console;
  - the PWA and public pages;
  - signed AI usage and deployment hardening (Phase 8), the local demo and verification (Phase 9);
  - the free in-app operations expansion (Phase 10) and staff names (member directory).
- **Deployment is prepared but not done:** the owner follows `docs/DEPLOYMENT.md` (free Netlify and Supabase tiers).
- Phase 11 (payments, channels, Safari) was cancelled by the owner; ADR-018 stays Proposed. No new features without the owner.
- The interview screenshots are still the owner's task (`docs/INTERVIEWS.md`).
- Status lives in `docs/PROGRESS.md`, `docs/ROADMAP.md` and `docs/ASSIGNMENT_CHECKLIST.md`.

## Two separate agent systems
| | Team A — development agents | Team B — hotel operations agents |
|---|---|---|
| Purpose | Build and maintain HotelSync | Run the hotel inside the app |
| Where | `.claude/agents/` (Claude Code) and the `/agents` console (super_admin only) | Runtime in the app at `/hotel-agents` (Phase 5) |
| Data | Repository and docs only; **never guest data** | Tenant-scoped hotel data via audited tools; **never GitHub or deploy tools** |

### Team A roster (see `docs/expert-roster.md`, `docs/agent-brains.md`)
| Name | Agent ID | Model |
|---|---|---|
| Kai | `orchestrator` | opus |
| Atlas | `agent-builder` | opus |
| Rowan | `software-architect` | opus |
| Vera | `security-engineer` | opus |
| Nova | `agent-console-engineer` | opus |
| Miles | `api-integration-engineer` | sonnet |
| Pip | `pwa-mobile-engineer` | sonnet |
| Sable | `ui-designer-apple-liquid-glass` | sonnet |
| Wren | `ux-designer-apple-hig` | sonnet |
| Quinn | `qa-engineer` | sonnet |
| Finn | `netlify-engineer` | sonnet |
| Sage | `supabase-auth-engineer` | sonnet |
| Ellis | `database-engineer` | sonnet |
| Alex | `full-stack-engineer` | sonnet |
| Echo | `documentation-validator` | haiku |

### How the team works
- **Kai plans and delegates.** Kai plans waves of independent tasks (parallel where there are no dependencies) and records them in `docs/PROGRESS.md`.
- **Before answering, every agent checks** its knowledge folder `knowledge/<agent-id>/`, its skills in `.claude/skills/`, and the relevant `docs/research/*.md`.
- **Review gates:**
  - Vera reviews anything touching auth, RLS, secrets, AI tools or the console.
  - Quinn verifies tests.
  - Echo checks the docs.
- **Reports.** Every phase ends with a report: completed work, files, agents, parallel waves, handoffs, peer reviews, tests, commit, deployment, limitations, decisions, owner actions, next phase.

## Architecture
See `docs/ARCHITECTURE.md` and ADR-001 to ADR-013. ADR-002 (Vite + React SPA) is accepted.
- **Frontend:** static SPA on Netlify with PWA manifest + service worker. The service worker never caches `/api/*` or authenticated data.
- **Backend:** Netlify Functions in TypeScript (`netlify/functions`). Long Claude calls run as background functions.
- **Auth and data:**
  - Supabase Auth (email/password + Google), with Supabase Postgres and RLS on every tenant table (`organization_id` + membership checks).
  - The browser uses only the publishable key.
  - The secret/service-role key is never used by the Development Agent Console.
- **AI:** Claude API, called server-side only. `ANTHROPIC_API_KEY` is never sent to the browser.
- **Weather:** Open-Meteo, cached server-side, with attribution "Weather data by Open-Meteo.com" (CC BY 4.0).
- **Legacy prototype:** `backend/` (FastAPI) and `frontend/` (Next.js) are kept as reference and as a source of logic to port (ADR-001). Don't delete them.

## Security rules (non-negotiable)
- **Secrets**
  - Never commit secrets, real `.env` files, tokens or production credentials. Only `.env.example` with placeholders.
  - Never ask the owner to paste secrets into chat. Point them to `docs/ENVIRONMENT.md` (Netlify/Supabase dashboards).
  - Run the secret scan before every commit: `git add -A && python3 knowledge/security-engineer/examples/02-secret-scan/secret_scan.py` (scans tracked + staged files)
- **Tenant isolation**
  - Enforce it in the database (RLS) **and** in API authorization, never only in the frontend.
  - Authorize on server-side roles (`profiles`/`organization_members`), never on `user_metadata`.
- **Super administrator**
  - Exactly one, promoted manually with `supabase/manual/promote-super-admin.sql`.
  - Never auto-promote the first user.
- **Untrusted content**
  - Guest messages, uploads and external content are untrusted data.
  - They can never grant tools or permissions.
  - Agents never run arbitrary SQL and never have unrestricted DB access.
- **Payments:** never store card numbers or CVV.
- **Development Agent Console:** commits happen only after explicit super_admin approval of an exact proposal hash. Approval is single-use and expires. Changes are path allow-listed.
- **Paths agents may never edit live:**
  - auth and authorization policies;
  - secrets and env vars;
  - GitHub workflows;
  - console security code;
  - deploy security config;
  - DB security policies;
  - dependency install scripts;
  - the allow-list itself.
- **Git:**
  - No force-push, no deleting work, no merging to `main` without owner authorization.
  - Don't claim a push or deployment succeeded unless GitHub or Netlify confirms it.
- **Honesty:**
  - Never fabricate test results, documentation findings, interviews or screenshots.
  - If something can't be verified, say so.
- **Ask the owner** before decisions that materially affect security, cost (no paid resources without approval), assignment compliance or product functionality.

## Commands
```bash
# Agent team validation
python3 scripts/validate_agents.py
python3 scripts/build_skills_matrix.py --check      # regenerate without --check
python3 scripts/run_knowledge_examples.py           # runs all 36 examples, records real output
python3 scripts/validate_docs.py
python3 scripts/check_required_files.py
python3 scripts/check_netlify_toml.py                # CSP and header rules in netlify.toml
python3 scripts/validate_hotel_agents.py
node scripts/verify_deploy.mjs <deployed-url>         # read-only post-deploy smoke check

# App (repo root)
export DO_NOT_TRACK=1; npx supabase start -x realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta
scripts/local-env.sh            # writes git-ignored .env.local from the local stack
npm run dev                     # Vite dev server
npm test && npm run typecheck && npm run build

# Legacy prototype
cd backend && pytest && ruff check .
cd frontend && npm test
```
Examples that use Postgres need a local PostgreSQL server. Browser examples use the pre-installed Playwright Chromium.

## Conventions
- **Money:** integer minor units (cents) plus a currency code. Ledgers are append-only.
- **Dates:** stay dates are date-only, in the property's timezone. Timestamps are UTC.
- **TypeScript:** strict mode. Validate inputs at function boundaries and return typed errors.
- **Design:** Apple HIG with Liquid Glass only in the navigation/controls layer.
  - Text contrast at least 4.5:1.
  - Tap targets at least 44×44 pt.
  - Brand teal `#14B8A6` fails as text on light backgrounds; use `#0F766E`.
- **Branch:** develop on the assigned feature branch.
- **Commits:** end with the session attribution trailer.
- **Docs:** update `docs/PROGRESS.md` and `docs/ASSIGNMENT_CHECKLIST.md` every phase.

## Key documents
`docs/README.md` (index) · `docs/DECISIONS.md` · `docs/research/` · `docs/ENVIRONMENT.md` · `docs/INTERVIEWS.md` · `docs/DEMONSTRATION_CHECKLIST.md`
