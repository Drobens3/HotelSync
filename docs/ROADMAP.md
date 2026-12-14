# HotelSync Roadmap

The roadmap follows the updated assignment requirements. Each phase ends with tests, a secret scan, documentation updates (README, PROGRESS, ASSIGNMENT_CHECKLIST), a commit and a push.

| Phase | Scope | Status |
|---|---|---|
| 0 | *(pre-pivot)* Prototype: FastAPI backend + Next.js frontend, multi-tenant schema, auth, dashboard, hotel-agent registry | Done — kept as reference (ADR-001) |
| 1 | Research and existing repository review | **Done** |
| 2 | Development agent team: 15 agents, 24 skills, knowledge folders with executed examples, roster, brains, CLAUDE.md | **Done** |
| — | **Mandatory stop: owner interviews agents** (`docs/INTERVIEWS.md`) | Owner authorized Phase 3 on 2026-12-14; interview screenshots still pending |
| 3 | Application foundation: Netlify-compatible architecture, Supabase project, auth (email/password + Google), migrations, tenant isolation, navigation, dashboard, demo data | **Done locally** (not deployed; see PROGRESS.md) |
| 4 | Core hotel management: reservations, front desk, rooms, guests, housekeeping, basic billing, Open-Meteo | **Done locally** (not deployed; see PROGRESS.md) |
| 5 | Hotel operations AI agents: runtime, core agents (Management, Front Desk, Reservation, Housekeeping, Billing, Concierge, Communication), chat, tools, approvals, history | **Done locally**: runtime, all 15 agents, chat, tools, approvals (real Claude calls await the owner's API key) |
| 6 | Development Agent Console: registry, Claude API chat, knowledge, proposals, diffs, approvals, GitHub commits, redeploy | **Done locally**: Claude and GitHub verified with mocks only, until the owner sets the keys |
| 7 | PWA and public pages: manifest, service worker, offline fallback, mobile layouts, How It Works, Resources, project guide | **Done locally** |
| 8 | Testing and deployment: full automated + browser + mobile + security tests, Netlify deployment, environment docs | **Preparation done**: cost controls (live AI off by default, US$0.50/US$0.25 daily caps), signed usage records (ADR-016), console content checks, CSP tightening, deploy config check and post-deploy smoke check. **The deployment itself waits on the owner's free Netlify/Supabase accounts** |
| 9 | University demonstration (`docs/DEMO_SCRIPT.md`, `docs/DEMONSTRATION_CHECKLIST.md`, `docs/COLLABORATION.md`) | **In progress: local demonstration materials ready** (2026-12-14). The presenter script (12–15 minutes, with Plan B for every hosted, key or token step), the collaboration summary and the checklist are written. Done locally: the full-stack demo spec `e2e/demo.spec.ts` (12/12) and 13 real local screenshots (`docs/evidence/local-demo/`). Still open: a rehearsal by the owner and the owner's interview screenshots. **The hosted demo waits on the Phase 8 deployment** (the owner's free Netlify and Supabase accounts) |
| 10 | Commercial expansion: payments, forecasting, inventory, maintenance, staff, analytics, subscriptions, channel integrations | Future |
