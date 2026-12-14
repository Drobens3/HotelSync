# Existing Repository Review

**Date reviewed:** 2026-12-14
**Reviewed by:** Kai (orchestrator) with Rowan (software-architect) perspective. This review was performed in the main Claude Code session before the project subagents existed.

## Honest timeline note

Application development **started before** the updated assignment requirements arrived. Under the original brief, a Phase 1 prototype was built and committed on branch `claude/wizardly-newton-irlke2`:

| Commit | Content |
|---|---|
| `5db9b69` | Initial commit (README only) |
| `424d6d4` | Backend foundation: multi-tenant schema with RLS, auth, RBAC, dashboard and agent APIs (Python/FastAPI) |
| `752c304` | Frontend prototype: Next.js app shell, dashboard, agent control center, auth pages |

No further application features will be built until the mandatory agent interviews take place (see `docs/ASSIGNMENT_CHECKLIST.md`).

## What exists

### Backend — `backend/` (Python 3.13, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16)

- About 4,600 lines in 48 modules, plus 741 lines of pytest tests. **54 tests pass** (re-run 2026-12-14 against local PostgreSQL 16).
- **36 tables** in one Alembic migration: organizations, subscriptions/plans, properties, property_settings, users, roles, permissions, role_permissions, user_property_access, user_sessions, auth_tokens, room_types, room_rates, rooms, guests, reservations, reservation_rooms, reservation_history, guest_folios, folio_transactions, payments, housekeeping_tasks, maintenance_tickets, hotel_business_dates, ai_agents, ai_agent_configurations, ai_agent_permissions, ai_agent_tasks, ai_agent_activity_logs, ai_agent_approvals, ai_usage_records, audit_logs, notifications, email_outbox, demo_requests.
- **Tenant isolation:**
  - PostgreSQL RLS policies on every tenant table, keyed on a transaction-local `app.current_org_id` setting.
  - The app connects as a non-owner role, so RLS cannot be bypassed.
  - The API layer also checks permissions for each property.
- **Double-booking prevention:** a GiST exclusion constraint on `(room_id, daterange)` for active reservation rooms.
- **Financial integrity:**
  - Money is stored as integer minor units.
  - Folio transactions are append-only: the app role has its UPDATE/DELETE rights revoked.
  - Idempotency keys prevent duplicate postings.
- **Auth:**
  - Passwords hashed with Argon2.
  - 15-minute JWT access tokens and rotating refresh tokens with replay detection.
  - CSRF protection with the double-submit cookie pattern.
  - TOTP MFA, account lockout, email verification, and password reset.
- **RBAC:** 12 system roles and 31 permissions.
- **Hotel operations agent registry:** 15 agents defined in code, each with tools graded by risk (low/medium/high). High-risk tools always require approval. **All agents are marked `planned`**: no agent runtime exists yet.
- **Demo seed:** "HotelSync Grand Hotel", 150 rooms, about 700 fictional guests, about 8,000 reservations, folios, payments, housekeeping, and maintenance. Also a second tenant, "Seaside Boutique Hotel", for isolation tests.

### Frontend — `frontend/` (Next.js 16, React 19, Tailwind v4, Radix-based components, Recharts, SWR)

- About 4,900 lines in 66 files. Typecheck, lint, and 3 unit tests pass. **The production build was not verified** (the run was interrupted).
- Pages:
  - landing page (pricing, FAQ, demo form)
  - sign-in/up, forgot/reset password, verify email
  - dashboard with 14 KPIs and 6 charts, using a validated color-blind-safe palette
  - AI Agent Control Center and agent detail pages (planned agents cannot be enabled)
  - AI command center (assistant disabled until a later phase), rooms board, properties, activity logs, notifications, subscription, settings (with MFA)
  - Phase-labelled placeholders for modules that are not built yet

## Gap analysis against the updated requirements

| Requirement | Prototype status | Gap |
|---|---|---|
| Netlify deployment without paid servers | FastAPI + Redis need a persistent server | **Architecture change required** (see `docs/DECISIONS.md`, ADR-001) |
| Supabase Auth (email/password + Google) | Custom auth in FastAPI | Replace with Supabase Auth; the custom auth becomes legacy |
| Supabase PostgreSQL + RLS | Plain PostgreSQL with GUC-based RLS | Port the schema to Supabase migrations with `auth.uid()` + `organization_members` RLS |
| super_admin + manual promotion SQL | `platform_super_admin` role exists | New `profiles.platform_role` and `supabase/manual/promote-super-admin.sql` |
| Development agents (.claude/agents, skills, knowledge) | None | Phase 2 (this phase) |
| Development Agent Console (`/agents`) | None (the existing `/app/agents` is the *hotel* agent center) | Phase 6; the hotel agent center moves to `/hotel-agents` |
| Open-Meteo weather | None | Phase 4 |
| PWA, offline fallback | None | Phase 7 |
| How It Works, Resources pages | None | Phase 7 |
| Front desk / reservations workflows | Data model only, no UI workflows | Phase 4 |
| Hotel agents with personal names, models, knowledge folders | Registry without names or models | Phase 5 (definitions); runtime in Phase 5 |

## What should be preserved

- **Domain model and constraints:** table design, exclusion constraint, minor-unit money, append-only ledgers, idempotency, audit logs. Port them to Supabase SQL migrations.
- **RBAC catalogue** (12 roles, 31 permissions) and the hotel agent tool risk model.
- **Dashboard metric definitions** (`backend/app/services/dashboard.py`). Port them to SQL views/functions or TypeScript.
- **Demo seed generator logic.** Port it to a TypeScript or SQL seed.
- **Frontend components:** UI kit, app shell, sidebar, charts with validated palette, KPI cards, agent cards, utilities. Reuse them in the Netlify-compatible frontend.
- **Tests:** the isolation, RBAC, and constraint test ideas become pgTAP/SQL tests and Playwright tests.

The Python backend stays in the repository as a **reference implementation** and is not deleted. Once its logic has been ported, it will be moved to `legacy/` (with approval).
