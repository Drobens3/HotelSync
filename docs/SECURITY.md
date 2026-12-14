# HotelSync Security

Owner: Vera (security-engineer). The Phase 3 baseline was reviewed on 2026-12-14. Related documents: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [DEPLOYMENT.md](DEPLOYMENT.md) and the [OWASP research](research/owasp-security.md).

## Controls in place (Phase 3)

| Area | Control | Evidence |
|---|---|---|
| Tenant isolation | RLS on all 9 public tables; composite `(property_id, organization_id)` foreign keys; no `anon` table privileges; no DELETE grants | `supabase/tests/02_isolation.sql`; `e2e/security.spec.ts` (user B reads 0 rows across 9 tables over HTTP) |
| Privileged operations | `security invoker` RPC wrappers in `public` call `security definer` functions in the non-exposed `private` schema. All functions set `search_path=''`; anon can execute none of them | Vera's review: `private.*` returns 404 through `/rpc/`; direct calls are denied |
| Platform role | `profiles.platform_role` is never taken from metadata. Column grants allow users to update only `display_name`. Exactly one super_admin, promoted by the owner with `supabase/manual/promote-super-admin.sql` | `01_identity.sql`, `06_promote_super_admin.sql`, `e2e/security.spec.ts` |
| Membership escalation | WITH CHECK policies; a last-owner guard; managers cannot create owners; every membership change is audited | `02_isolation.sql`, `07_security_review_fixes.sql` |
| Money integrity | Reservation currency must equal the property currency. `total_minor` and `currency` cannot be updated by clients; a price-change RPC is planned for Phase 4 | `07_security_review_fixes.sql` |
| Double booking | Exclusion constraint on `(room_id, daterange)` for active reservations | `03_reservations.sql` |
| Audit | `audit_logs` is append-only (enforced by trigger); writes go only through definer functions | `01`, `07` SQL tests |
| Authentication | Supabase Auth: email confirmation required; password of at least 10 characters with upper case, lower case and a digit; secure password and email change; Google sign-in through PKCE with the nonce check enabled | `supabase/config.jsonc`; `e2e/auth.spec.ts`. The hosted project must be configured to match; see DEPLOYMENT.md §4 |
| API functions | JWT verified with `getClaims`; tampered, expired and anon tokens get 401; `no-store`; generic 500s; only the publishable key is used | `netlify/**/*.test.ts`, `netlify/tests/live-me.mts` |
| Browser | Only `VITE_SUPABASE_URL` and the publishable key are bundled (bundle checked by grep). No `dangerouslySetInnerHTML`. Return paths go through `safeReturnPath`. Fixed error messages, with no text reflected from the URL or server | `src/**/*.test.ts(x)`, Vera's review |
| HTTP headers | CSP without `unsafe-inline`, `frame-ancestors 'none'`, HSTS, nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options | `netlify.toml`. Not yet verified on a live deploy |
| Secrets | `.env*` files are git-ignored; `.env.example` contains placeholders only; a secret scan runs before every commit | `knowledge/security-engineer/examples/02-secret-scan/` (0 findings in 490+ files) |

## Review log
| Date | Reviewer | Scope | Verdict |
|---|---|---|---|
| 2026-12-14 | Vera | Phase 3: DB, RLS, functions, CSP, SPA auth, secrets | Approved with conditions: 0 critical, 0 high, 3 medium, 5 low/info |
| 2026-12-14 | Vera | Re-review of the fixes for those findings | **GO for Phase 3.** 6 of 8 resolved. #1 is partly resolved (a client still chooses `total_minor` on insert; this moves to the Phase 4 pricing RPC). #3 waits on the owner. No regressions. One new low finding: the `audit_logs` foreign key blocks deleting an organization |

## Open items
- **Before the first hosted deploy:**
  - Apply the auth hardening to the hosted Supabase project (DEPLOYMENT.md §4).
  - Pin the CSP `connect-src` to the project ref.
- **Before a member-management UI:** add an invitation/accept flow. Today an owner can add any existing user id without that user's consent.
- **Phase 4:**
  - An audited price-change RPC.
  - Server-computed reservation totals. Today a front_desk user can choose `total_minor` when inserting a reservation (medium, carried over from #1).
  - Decide how audit records are retained before any organization-delete feature is built (low).
  - A folio ledger with append-only postings.
- **Owner decision:** all members of an organization, including housekeeping and viewer staff, can read guest PII. The owner should confirm this, or roles should be narrowed in Phase 4.
- **Not yet tested:**
  - real Google login;
  - WebKit/Safari;
  - headers on a live Netlify deploy;
  - concurrency of the 3-organization cap.

## Rules for every change
These rules are summarized in CLAUDE.md:
- Secrets are never committed.
- No service-role key in the runtime (ADR-011).
- Untrusted content cannot grant permissions.
- Vera reviews auth, RLS, secrets, AI tools and the console.
- Results are never reported unless they were actually run.
