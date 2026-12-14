# Interview 03: Security Engineer (Vera)

| | |
|---|---|
| Interviewee | Vera (`security-engineer`), Team A |
| Question (verbatim) | "@agent-security-engineer HotelSync allows AI agents to access hotel information and allows development agents to propose application code changes. Explain how we prevent unauthorized access, cross-tenant data exposure, prompt injection, unauthorized GitHub commits, secret leakage, and excessive API spending. Explain every required environment variable." |
| Date | 2026-12-14 |
| Context | Conducted in the Claude Code build session at the owner's request. Vera is read-only, so Kai (orchestrator) saved her answer verbatim. |

Short version: I treat every input as untrusted, and that includes the AI. Phase 3 controls for auth, tenancy and secrets are **built and tested**. The AI agent controls (prompt injection, the commit flow, spending) are **designed and proven in standalone examples only**. No AI feature exists until Phases 5–6.

## 1. Unauthorized access (built, Phase 3)
- **Sign-in:** Supabase Auth. Email confirmation is required. Passwords need at least 10 characters with upper case, lower case and a digit. Google sign-in uses PKCE with the nonce check (`supabase/config.jsonc`).
- **Functions:** every Function verifies the JWT with `getClaims` through `requireUser()` (`netlify/lib/auth.ts`). Tampered, expired and anonymous tokens get 401. Responses are `no-store` and errors are generic.
- **Roles:** roles come from the database (`profiles.platform_role`, `organization_members.role`), never from `user_metadata`. Users can update only `display_name`. There is exactly one super_admin, promoted manually by the owner with `supabase/manual/promote-super-admin.sql`. Self-promotion fails with `permission denied` (`supabase/tests/01_identity.sql`, `06_promote_super_admin.sql`).
- **Route guards in the SPA** are UX only. Enforcement happens in RLS and the Functions.

## 2. Cross-tenant data exposure (built)
- RLS is on all 9 public tables, with membership checks on `organization_id`.
- Composite `(property_id, organization_id)` foreign keys. No `anon` table grants and no DELETE grants.
- Privileged operations are `security invoker` wrappers that call `security definer` functions in the non-exposed `private` schema, all with `search_path=''`.
- ADR-011: no service-role key in the runtime, so RLS always applies.
- Evidence: `supabase/tests/02_isolation.sql`, plus `e2e/security.spec.ts`, where user B reads 0 rows across all 9 tables over HTTP.
- ADR-014 (owner decision): housekeeping and viewer roles will not see guest PII. This is **planned for Phase 4** and will be enforced in the database. Today every member can still read PII.

## 3. Prompt injection (designed, Phases 5–6)
There is no complete fix for prompt injection (OWASP LLM01). The design therefore assumes the model can be tricked and puts the limits outside it:
- Guest messages, uploads and web or repository text are wrapped in `<untrusted>` delimiters. The guest cannot close the delimiter early.
- Each agent has a tool allow-list. The server re-checks every `tool_use` against four things: the agent's grant, the user's permission, a tenant match, and approval for high-risk actions. The model never makes an authorization decision.
- Team B (hotel agents) never gets GitHub or deploy tools. Team A (development agents) never gets guest data (ADR-003). Agents never run arbitrary SQL.
- Evidence: `knowledge/security-engineer/examples/01-prompt-injection-tool-guard/`, which I re-ran today. "Refund $500" injected by a guest is denied (`tool_not_granted_to_agent`). A cross-tenant lookup is denied. A finance refund returns `requires_human_approval`.

## 4. Unauthorized GitHub commits (designed, Phase 6, ADR-006)
- Only a super_admin can use `/agents`. The role is re-checked against the database on every request.
- **Path allow-list:** only low-risk UI, docs and `public/content/` can change. Auth code, `netlify/functions/**`, `supabase/**`, `.github/**`, `netlify.toml`, `package*.json`, env files, `.claude/**` and the allow-list itself are denied. Traversal and absolute paths are rejected before any GitHub call. Evidence: `examples/03-path-allowlist/`, re-run today, "all 12 path cases passed".
- **Approval:** each approval is bound to the proposal's SHA-256, the base commit SHA and a 24-hour expiry. It is used up atomically (`status='pending'` → `approved`, so a second approval does nothing). Rejection is final. A chat message saying "approved" is never an approval.
- **Commit:** made through the Git Data API with `force:false`. A 409 or 422 response marks the proposal stale and is never retried. Request, approval and outcome are all audit-logged.
- **Token:** a fine-grained token for this one repository only, with Contents write and Metadata read. No Workflows or Administration permission, and it expires.

## 5. Secret leakage (built)
- Only `VITE_SUPABASE_URL` and the publishable key go into the browser bundle. The bundle was checked with grep.
- Secrets live only as Netlify "Contains secret values" variables. Netlify's own secret scanning fails a build whose output contains them.
- `.env*` files are git-ignored and `.env.example` has placeholders only. The CSP has no `unsafe-inline`.
- A secret scan runs before every commit. Re-run today: **496 files scanned, 0 findings**.
- The owner is never asked to paste secrets into chat.

## 6. Excessive API spending (planned, ADR-013 still Proposed)
- Proposed caps are $5/day for development agents and $2/day for hotel agents, checked **before** each Claude call.
- Every call's `usage` is recorded in `ai_usage_records`. Long jobs run as background functions.
- The workspace spend limit in the Claude Console is the hard backstop. Retries follow `retry-after`, and spend-cap errors are never retried.
- **Owner action:** confirm the caps before Phase 5.
- Other cost limits: at most 3 organizations per user, Supabase auth rate limits, and deploy previews off by default to save Netlify credits.

## Environment variables

| Name | Where set | Browser-exposed | Phase | Purpose |
|---|---|---|---|---|
| `SUPABASE_URL` | Netlify env (Functions) | No | 3 (in use) | Supabase project URL for Functions |
| `SUPABASE_PUBLISHABLE_KEY` | Netlify env (Functions) | No (browser-safe anyway) | 3 (in use) | Client bound to the user's JWT, so RLS applies |
| `VITE_SUPABASE_URL` | Netlify env (build) | **Yes** | 3 (in use) | SPA sign-in and data |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Netlify env (build) | **Yes** | 3 (in use) | Publishable key, protected by RLS |
| `ANTHROPIC_API_KEY` | Netlify **secret**, Functions only | No, never `VITE_` | 5–6 | Claude API for both agent systems |
| `GITHUB_TOKEN` | Netlify **secret** | No | 6 | Commits approved console proposals |
| `GITHUB_OWNER` / `GITHUB_REPO` / `GITHUB_BRANCH` | Netlify env | No | 6 | Target repository and branch (`Drobens3`/`HotelSync`/`main`) |
| `NETLIFY_SITE_ID` | Netlify env (optional) | No | 6 | Site whose deploy status is checked |
| `NETLIFY_API_TOKEN` | Netlify **secret** (optional) | No | 6 | Reads deploy status after a commit |
| `AI_DAILY_BUDGET_*_DEV_AGENTS` / `_HOTEL_AGENTS` | Netlify env (optional) | No | 5–6 | Daily spending caps |
| `OPEN_METEO_API_KEY` | Netlify secret | No | Commercial only | Not needed on the free tier |
| `MAILPIT_URL` | Local `.env` only | No | 3 (tests) | Local email capture for `netlify/tests/live-me.mts` |

- **Not environment variables:** the Google OAuth client ID and secret are set in the Supabase dashboard and Google Cloud.
- **ADR-011:** there is no Supabase secret or service-role key anywhere in the app.
- **Variables in `netlify.toml` never reach Functions.** Set them in the Netlify UI instead.
- **The legacy FastAPI/Next.js variables** in `.env.example` (`DATABASE_URL`, `SECRET_KEY`, etc.) are for the local reference prototype only (ADR-001). They are not used on Netlify.

## Gaps and unverified items
- **Variable name mismatch:** ADR-013 says `AI_DAILY_BUDGET_USD_*`, but `.env.example` and `docs/ENVIRONMENT.md` say `AI_DAILY_BUDGET_CENTS_*`. Cents matches the money convention, so ADR-013 should be fixed to match.
- **Stale doc:** `docs/SECURITY.md` still lists guest-PII visibility as an open owner decision, but ADR-014 settled it.
- **Not tested on a hosted deploy:** live security headers, real Google login, Safari/WebKit, and the hosted Supabase auth settings. The CSP `connect-src` still allows `*.supabase.co` and should be pinned to the project ref.
- **Open medium finding:** a front_desk user can choose `total_minor` when inserting a reservation. This is fixed by the Phase 4 pricing RPC.
- **Not built yet:** everything AI-related (sections 3, 4 and 6). It exists only as examples and has not been integration-tested.
