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
| HTTP headers | CSP without `unsafe-inline`, `frame-ancestors 'none'`, HSTS, nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options; `connect-src` pinned to the one Supabase project origin by a build-time meta CSP (F3) | `netlify.toml`, `build/supabaseCsp.ts`. Not yet verified on a live deploy |
| Secrets | `.env*` files are git-ignored; `.env.example` contains placeholders only; a secret scan runs before every commit | `knowledge/security-engineer/examples/02-secret-scan/` (0 findings in 490+ files) |

## Review log
| Date | Reviewer | Scope | Verdict |
|---|---|---|---|
| 2026-12-14 | Vera | Phase 3: DB, RLS, functions, CSP, SPA auth, secrets | Approved with conditions: 0 critical, 0 high, 3 medium, 5 low/info |
| 2026-12-14 | Vera | Re-review of the fixes for those findings | **GO for Phase 3.** 6 of 8 resolved. #1 is partly resolved (a client still chooses `total_minor` on insert; this moves to the Phase 4 pricing RPC). #3 waits on the owner. No regressions. One new low finding: the `audit_logs` foreign key blocks deleting an organization |
| 2026-12-14 | Vera | Phases 4–7: workflow RPCs, folios, PII lockdown, Development Agent Console, hotel-agent runtime, frontend guards | **GO with conditions.** 0 critical, 0 high, 5 medium, 8 low/info. Verified OK: RLS on every table, definer `search_path`, no anon grants, guest data hidden from housekeeping/viewer, append-only ledgers, both approval flows, the forbidden-path allow-list, no service-role key. Fixes and open decisions: see below |
| 2026-12-14 | Vera | Phase 8, first pass: signed usage, live-AI switch, caps, console content checks, allow-list change, CSP, deploy checks | **GO with conditions C1–C3.** F1 and F2 medium, F3–F5 low, F6–F7 info/low; PoCs and DB probes, all rolled back |
| 2026-12-14 | Vera | Phase 8 re-review of the fixes | **GO with condition C4.** C1–C3, F4 and F7 fixed and probed; F5 accepted as documented. New F8 (medium), fixed by Kai in the same push (below) |
| 2026-12-14 | Vera | Phase 10, first pass: operations migration (work orders, inventory ledger, shifts, forecast, analytics), 12 new hotel-agent tools, ADR-018 | **GO with conditions.** 0 critical/high/medium, 6 low (P10-L1–L6), 1 info (P10-I1). Verified OK by rolled-back probes: tenant isolation of every new RPC, private helpers not client-callable, append-only stock ledger (incl. TRUNCATE), unit costs hidden from housekeeping, pinned agent args |
| 2026-12-14 | Vera | Phase 10 re-review: fixes for P10-L1–L5/I1 and the Phase 10 UI | **GO with conditions.** Fixes hold; UI clean (plain-text rendering, no costs to housekeeping, role gating matches the database). New lows P10-F1–F3, info P10-Ia–Ic |
| 2026-12-14 | Vera | Phase 10 final re-check: fixes for P10-F1–F3, Ib, Ic | **GO with conditions.** Reject authorization, revokes and the card walker sound (walker bounded by the 4,000-byte args cap). New lows P10-R1 (regression), P10-R2; info P10-I-1 |
| 2026-12-14 | Vera | Phase 10 final check of `20261220000005` (R1, R2, I-1) | **GO for Phase 10.** All three fixed; `post_entry` and the stock-movement function changed only in the intended argument (body diffs); no regression of earlier fixes. Residuals N1 (low, documented) and N2 (info, fails closed) |
| 2026-12-14 | Vera | Finalisation: member directory (`20261221000001`) and the rewritten DEPLOYMENT.md / ENVIRONMENT.md | **GO.** Directory: tenant isolation, grants and no email leak verified by probes; L1 accepted (former email prefix after an email change), L2 fixed (role shown with names). Deployment docs: M1 fixed (never add demo users to the Supabase organization), L1–L3 and I1–I3 wording fixed |

### Phases 4–7 findings and status
| # | Finding | Status |
|---|---|---|
| M1 | Two identical agent charges or payments shared an idempotency key, so the second was skipped but reported "Done" | **Fixed:** the key is the unique proposal id (`tools.json`, `tools.ts`). Live check: two identical approved charges give 2 ledger entries |
| M2 | Any member could record a fake 100 USD usage row and use up the organization's AI budget | **Fixed (ADR-016, owner decision):** usage records need an HMAC signature made by the server with `AI_USAGE_SIGNING_SECRET` and checked against the Supabase Vault copy. Each record is bound to the caller, expires after 5 minutes and has a one-time nonce. The unsigned RPCs were dropped. Tests: `15_signed_ai_usage.sql` and unit tests |
| M3 | Housekeeping and viewer could read audit details (reasons, amounts) | **Fixed:** `audit_logs` is readable only by roles that may read guest data. SQL tests 11 and 14 |
| M4 | No platform-wide AI cap or per-user rate limit; the budget check is not atomic | **Fixed (ADR-013/016, owner decision; revised after Vera's second review F2/F4):** live AI is off until `AI_LIVE_ENABLED=true`. Caps: $0.50 for development agents, $0.25 per hotel, $0.25 for all hotels together. Before every call the database atomically reserves its worst-case cost against the signed caps and the 60-per-10-minutes rate limit (`reserve_ai_usage`, under a lock), and refuses before Claude is called. After the call it settles to the real cost; a failed settlement keeps the worst case counted. The unsigned platform-spend query (F4 oracle) was dropped. **Remaining:** one call can cost more than its estimate when text has fewer than 3 characters per token (F5, documented). An Anthropic Console spend limit is the free backstop (owner) |
| M5 | The console allow-list includes executable TSX, so a human reading the diff is the only control | **Mitigated (owner decision 2026-12-14: keep `.tsx`/`.md`/`.json` behind strict checks):** `netlify/lib/devConsole/codeSafety.ts` refuses proposed content at creation, on the detail view, before the approval is consumed and again on the approved payload. TSX may not use network/exfiltration APIs, dynamic code, browser globals/storage/cookies/session, HTML/script injection sinks, absolute or protocol-relative URLs (two href-only attribution links excepted) or imports beyond `react`, `clsx`, `lucide-react`, the allow-listed component folders and `src/components/ui`; JSON and Markdown have their own rules. The UI marks TSX proposals "Contains executable code — review carefully". **Remaining:** static checks are not a sandbox and can be evaded by determined obfuscation, so human diff review stays mandatory; CSP `img-src` is now `'self'` only (`netlify.toml`). Tests: `codeSafety.test.ts`, `devConsole.test.ts`, `AgentsConsole.test.tsx` |
| L1 | Messages were stored as non-PII even after guest text or guest-data tools were used | **Fixed** (`handlers.ts`, unit tests) |
| L2 | Housekeeping could move a dirty room to inspected through an inspect task | **Fixed** (migration `20261218000001`, SQL test 14) |
| L3 | `*_API_URL` test overrides are honoured in production | **Fixed:** overrides are honoured only for loopback addresses (`netlify/lib/aiGate.ts`, unit-tested) |
| L4 | Pending proposals can store unknown arg keys (execution rejects them) | **Fixed in the API:** such proposals are listed as `invalid` and cannot be approved (unit test). The database still stores what the RPC is given; execution re-validates |
| L5 | Dev console repository file content is not defanged inside its data tag | **Fixed:** `defangRepositoryText` (`handlers.ts`) replaces the bracket of any opening or closing `untrusted…` wrapper-like tag (any case/spacing, also full-width) with `‹`, the hotel side's substitution, applied only to wrapper tags so TSX context stays intact. Tests: a file containing the closing tag leaves exactly one server-written closing tag (`devConsole.test.ts`, `codeSafety.test.ts`) |
| L6 | Users can write records attributed to themselves (assistant messages, tool-call audit) | Open, low; attributed to the caller |
| L7 | `GITHUB_BRANCH` defaults to `main` | Owner sets it explicitly in Netlify |
| L8 | A model-written commit title could contain newlines (fake trailers) | **Fixed:** the title is reduced to one line, 120 characters at most |

- **F7 (fixed):** `scripts/verify_deploy.mjs` now base64url-decodes `eyJ...` JWT-shaped strings in served and local bundles and fails on `role: "service_role"` (the plain-text `service_role` pattern could not see a legacy key).

### Phase 8 findings and status
| # | Finding | Status |
|---|---|---|
| F1 | A live-imported, console-editable TSX file plus bypassable static checks (two PoCs) | **Fixed:** the landing text is data (`public/content/landing-features.json`), rendered as validated plain text by a component outside the allow-list. No allow-listed TSX is imported anywhere, and a guard test enforces that (`units.test.ts`). Nova's tokenizer pass refuses both PoCs |
| F2 | Spend went unrecorded once the record rate limit was hit, so caps could be bypassed | **Fixed:** reserve-then-settle; the database refuses before any Claude call (ADR-016) |
| F3 | CSP `connect-src` allowed any Supabase project | **Fixed:** a build-time meta policy pins the exact project origin (`build/supabaseCsp.ts`) |
| F4 | An unsigned query revealed platform-wide hotel spend | **Fixed:** dropped; caps travel inside signed reservations |
| F5 | The worst-case estimate assumes 3 characters per token | **Accepted (documented):** one call can exceed its reservation; the real cost is settled and counted |
| F6 | The owner pastes the signing secret into the SQL Editor | **Mitigated:** instructions to avoid saved snippets and history, or to use the dashboard Vault page instead (`supabase/manual/`) |
| F7 | `verify_deploy.mjs` could not see a legacy service-role JWT | **Fixed:** JWT-shaped strings are decoded and `role` is checked |
| F8 | An allow-listed `*.test.tsx` would run under `npm test` on developer machines, and a Function-constructor trick (R1) passes the static checks | **Fixed:** test, spec, story and `__tests__`/`__mocks__` paths are denied (`allowlist.ts`, reviewed by Vera as the fix she proposed); vitest excludes the console-editable folders; regression tests. **Residual R1:** a determined author can still smuggle code past `codeSafety.ts`. It is accepted only because such code is never bundled or run; any future import of those folders needs Vera's review (the guard test fails otherwise). An AST-based check is the recommended next step |


### Phase 10 findings and status
IDs carry a `P10-` prefix so they do not clash with the Phases 4–7 IDs above. Fix migrations: `20261220000003_phase10_review_fixes.sql`, `20261220000004_phase10_rereview_fixes.sql`, `20261220000005_phase10_final_fixes.sql`; tests `supabase/tests/43_*`, `44_*` (and the final-fix tests).

| # | Finding | Status |
|---|---|---|
| P10-L1 | Approval was per tool, so a role the executing RPC refuses for those arguments could approve and use up the proposal | **Fixed:** approvers are the tool map ∩ the roles the RPC accepts for those arguments and that row (`private.can_approve_hotel_proposal`), mirrored in `catalog.ts` |
| P10-L2 | A member could use a pending proposal's idempotency key first and block the approved execution | **Fixed:** the `hotel-proposal:` prefix is reserved for the approver of that proposal (approved/executed, same org and tool, matching values), in folio postings and stock movements |
| P10-L3 | The card-number check missed dots, slashes, double spaces and "cvv 123" | **Fixed:** 13–19 digits with short separators (Luhn for 13–15), CVV-style patterns; SQL and TS twins. **Remaining:** digits split by letters, full-width digits, 4+ separators, a number split across fields or across separate short strings are not detected (heuristic) |
| P10-L4 | `create_hotel_proposal` had no card check in the database | **Fixed**, then regressed for numeric JSON values (P10-R1), see below |
| P10-L5 | Work-order free text can carry prompt injection to other users' agents; approvers saw raw ids | **Mitigated:** tool results stay wrapped as untrusted data and writes still need human approval; the approval card shows resolved, human-readable arguments and labels free text "entered by staff — not verified"; everything is rendered as plain text |
| P10-L6 | Staff free text (work orders, notes) may contain guest details and is readable by all roles | **Accepted (documented limitation, ADR-017):** UI guidance and review; the database cannot prove text is PII-free |
| P10-I1 | Maintenance prompt claim and Inventory agent roles did not match the database | **Fixed:** prompt corrected; housekeeping added to the Inventory agent (it may only approve usage) |
| P10-F1 | Upper-case UUIDs made an approved proposal fail at execution | **Fixed:** the runtime lower-cases UUID fields; the database refuses non-canonical UUIDs |
| P10-F2 | A card number split by line breaks or tabs passed the proposal check | **Fixed:** keys and string values are checked as real text (`private.jsonb_has_card_text`) |
| P10-F3 | Reject was allowed more widely than approve (a veto on the workflow) | **Fixed:** reject only for the creator, owner/manager or an eligible approver; the API returns `can_reject` and the UI follows it |
| P10-Ia/Ib/Ic | Undetected card formats (documented under P10-L3); two helpers executable by clients; approver could post different text under their reserved key | **Ib fixed** (revoked); **Ic** tightened, completed in P10-R2 |
| P10-R1 | Regression from F2: card numbers stored as JSON numbers were accepted again | **Fixed** (`20261220000005`): the proposal check runs on the whole document text and on every key, string and number; test 45. **Remaining (N1, low):** separate short strings or nested arrays of short numbers that together form a card number are not detected; the runtime schemas reject such shapes |
| P10-R2 | Reserved-key matching only compared fields the proposal carried; `note` was not compared | **Fixed** (`20261220000005`): strict match (absent means null) for charge description, payment reference and stock note. The payment description is server-built from the matched method, so it is not compared (reviewed as sound) |
| P10-I-1 | Upper-case UUIDs nested or in other forms were not refused at creation (execution still refused them) | **Fixed** (`20261220000005`): any hyphenated upper-case UUID anywhere in the args is refused (a pasted one in a note too). **N2 (info, fails closed):** a hyphenless upper-case UUID passes creation, but the runtime UUID check requires hyphens and execution refuses it |

## Open items
- **Member directory (`list_organization_members`, `20261221000001`):** exposes only same-organization display names and roles to members of that organization (no email, no platform role). A display name equal to the email local part (the sign-up fallback in `handle_new_user`) is returned as null, so the directory never reveals part of a co-worker's email; the UI then shows the role and a short id. Test `46_member_directory.sql`. Reviewed by Vera (GO): L1 (low, accepted) — after an email change, a fallback name equal to the *former* local part stays visible to co-members until the user sets a name; L2 (low, fixed) — the UI always shows the role next to a name ("Name · Role"), so a chosen display name cannot pass as another member's role.
- **Before the first hosted deploy:**
  - Apply the auth hardening to the hosted Supabase project (DEPLOYMENT.md steps 6–7).
  - Set `VITE_SUPABASE_URL` in Netlify before the first deploy build: the build pins the CSP `connect-src` to that exact project origin via an injected meta policy (`build/supabaseCsp.ts`; Vera F3, **fixed in code**, confirm on the live deploy with `scripts/verify_deploy.mjs`). The header keeps a `*.supabase.co` wildcard only as the outer bound.
- **Before a member-management UI:** add an invitation/accept flow. Today an owner can add any existing user id without that user's consent.
- **Phase 4 (done):** server-computed reservation totals (clients lost INSERT/UPDATE on reservations) and an append-only folio ledger. Still open: an audited price-change RPC, and how audit records are retained before any organization-delete feature is built (low).
- **Guest PII (ADR-014, decided by the owner):** housekeeping and viewer roles must not see guest PII. This is enforced in the database (Phase 4) and the audit log (Vera M3).
- **Phases 4–7 review:** M2 fixed (ADR-016); M4 fixed (reserve-then-settle, ADR-013/016); M5 decided by the owner and mitigated with server-side content checks (`codeSafety.ts`); L5 fixed; remaining lows are in the table above.
- **Not yet tested:**
  - real Google login;
  - WebKit/Safari;
  - headers on a live Netlify deploy;
  - concurrency of the AI caps under parallel sessions (the advisory lock was reviewed by reading the code, not load-tested);
  - Supabase Vault access from the definer function on a hosted project (owner's project needed).

## Rules for every change
These rules are summarized in CLAUDE.md:
- Secrets are never committed.
- No service-role key in the runtime (ADR-011).
- Untrusted content cannot grant permissions.
- Vera reviews auth, RLS, secrets, AI tools and the console.
- Results are never reported unless they were actually run.
