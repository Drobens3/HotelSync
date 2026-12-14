# Interview 01 — Rowan (Software Architect)

| | |
|---|---|
| Interviewee | Rowan (`software-architect`, opus) |
| Question (verbatim) | "@agent-software-architect Read the HotelSync research documents and expert roster. Draw the proposed application architecture, including the frontend, PWA service worker, Netlify Functions, Supabase, Open-Meteo, Claude API, GitHub, and automatic Netlify redeployment. Explain the folder structure, major architectural risks, and how those risks will be addressed." |
| Date | 2026-12-14 |
| Context | Conducted in the Claude Code build session at the owner's request |

Phase 3 is already built, so this answer separates what **exists** (built and tested locally, not deployed) from what is **planned**. Sources: [ARCHITECTURE.md](../../ARCHITECTURE.md), [DECISIONS.md](../../DECISIONS.md), [PROGRESS.md](../../PROGRESS.md), [research/netlify.md](../../research/netlify.md), [research/supabase.md](../../research/supabase.md).

## 1. Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser / installed PWA (untrusted)"]
    SPA["Vite + React SPA - EXISTS<br/>publishable key only"]
    SW["Service worker - PLANNED Phase 7<br/>static shell only, never /api or auth"]
  end
  subgraph Netlify
    CDN["Static assets dist/ - EXISTS"]
    FN["Functions /api/* - EXISTS: health, me<br/>verify JWT, act as the user"]
    BG["Background functions - PLANNED<br/>long Claude jobs, 15 min"]
  end
  subgraph Supabase
    AUTH["Auth: email/password + Google - EXISTS"]
    DB[("Postgres + RLS on every table - EXISTS")]
  end
  OM["Open-Meteo - PLANNED Phase 4"]
  CL["Claude API - PLANNED Phases 5-6"]
  GH["GitHub Git Data API - PLANNED Phase 6"]

  SW -.-> SPA
  SPA --> CDN
  SPA -->|sign in| AUTH
  SPA -->|user JWT, RLS-filtered| DB
  SPA -->|user JWT| FN
  FN -->|user JWT| DB
  FN --> BG
  FN -.->|cached in Postgres| OM
  BG -.->|ANTHROPIC_API_KEY, server only| CL
  FN -.->|GITHUB_TOKEN, after super_admin approval| GH
  GH -.->|push to deploy branch triggers build| CDN
```

**Trust boundaries.** The browser is untrusted. Every data request carries the user's Supabase JWT, and RLS decides visibility. Functions re-verify the JWT (`netlify/lib/auth.ts`, `requireUser`) and query **as the user** with the publishable key. No component uses the service-role key (ADR-011). Anthropic and GitHub secrets will exist only as Netlify secret env vars, read by Functions.

**Redeploy loop (planned, Phase 6).** A super_admin approves an exact proposal hash in the Development Agent Console. The Function then checks the path allow-list (ADR-006), commits through the Git Data API with `force: false`, and Netlify rebuilds from the configured branch (ADR-008). Approvals are single-use and expire after 24 h.

## 2. Folder structure

| Path | Status | Purpose |
|---|---|---|
| `src/` (`lib/`, `routes/`, `components/`) | exists | SPA: Supabase client, auth context, pages, shared UI |
| `src/agents/hotel-operations/` | planned (Phase 5) | Team B runtime agent definitions |
| `src/generated/dev-agent-registry.json` | planned (Phase 6) | Generated from `.claude/agents/` (ADR-004) |
| `netlify/functions/*.mts` | exists (`health`, `me`) | One file per endpoint |
| `netlify/lib/` | exists | Auth guard, HTTP errors, env validation. Shared code, not deployed as functions |
| `netlify.toml` | exists | Build, SPA rewrite, CSP and security headers |
| `supabase/migrations/` | exists (6) | Schema, RLS, RPCs, security-review fixes |
| `supabase/tests/`, `e2e/` | exist | SQL security tests, Playwright e2e |
| `supabase/manual/promote-super-admin.sql` | exists | The only way to create the super admin |
| `public/` | exists | Static assets; PWA manifest and `sw.js` arrive in Phase 7 |
| `.claude/agents/`, `.claude/skills/`, `knowledge/` | exist | Team A agents, skills, knowledge |
| `backend/`, `frontend/` | kept | Phase 0 prototype, reference only (ADR-001) |

## 3. Major risks and mitigations

| # | Risk | Mitigation | Status |
|---|---|---|---|
| 1 | **Cross-tenant data leak** | RLS on every table using `private.is_org_member`/`has_org_role`; composite FKs `(property_id, organization_id)`; Functions re-check membership; two-tenant negative tests | Done: 178 SQL checks and e2e pass locally |
| 2 | **Privilege escalation to super_admin** | Column-level grants; `platform_role` never read from `user_metadata`; manual promotion script only | Done, SQL-tested |
| 3 | **Secret leakage** (Anthropic, GitHub, Supabase secret key) | Only the URL and publishable key are bundled; no service-role key (ADR-011); secret scan before every commit; Netlify secret scanning | Done for Phase 3 |
| 4 | **Function timeouts** (60 s sync) | Claude calls stream within 60 s or run as background functions (15 min) with status polling. My budget example shows a large code proposal (~95 s, estimated) fails synchronously and fits as a background job | Planned (Phases 5–6) |
| 5 | **AI cost runaway** | Daily caps of $5 for dev agents and $2 for hotel agents, per-endpoint rate limits, server-side model mapping (ADR-005) | ADR-013 proposed; **owner must confirm before Phase 5** |
| 6 | **Prompt injection / unsafe agent tools** | Guest text and repository text are delimited as untrusted data; no arbitrary SQL; tools are typed, tenant-scoped and audited; Team A never gets guest data and Team B never gets GitHub (ADR-003) | Planned |
| 7 | **Stale or tampered code proposals** | Approval bound to the proposal SHA-256 and base commit SHA, single-use with 24 h expiry; path allow-list denies auth, functions, `supabase/**`, workflows, `netlify.toml` and the allow-list itself | Planned (Phase 6) |
| 8 | **Netlify Free credit exhaustion** (300 credits, about 20 production deploys a month) | Batch console commits, deploy previews off, no redeploy loops | Policy set (ADR-006) |
| 9 | **Service worker serving stale or private data** | Cache only the hashed static shell; never `/api/*` or auth responses; `no-cache` on `sw.js` and `index.html` | Planned (Phase 7) |
| 10 | **Open-Meteo outage or slowness** | Server-side fetch with a timeout, Postgres cache per rounded coordinate, a "weather unavailable" UI state, CC BY 4.0 attribution | Planned (Phase 4) |
| 11 | **Supabase Free project pauses after a week of inactivity** | Documented in DEPLOYMENT.md; owner resumes it before the demo | Owner action |
| 12 | **Guest PII visible to too many roles** | ADR-014: housekeeping and viewer roles are denied guest PII in the database | Accepted; implementation in Phase 4 |

## 4. What I have not verified

- **Nothing is deployed yet.** Netlify and hosted Supabase need your accounts, so no production behaviour has been observed.
- **The 95 s proposal duration is an estimate** from my budget example, not a measurement.
- **GitHub branch protection on `main`** could conflict with the console committing directly to it (ADR-008). It will be checked once the repository settings are known, and protections will not be bypassed.
- **Free-plan limits and model IDs** were retrieved on 2026-12-14. They must be re-checked at implementation time.
