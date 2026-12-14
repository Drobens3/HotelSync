# Development Agent Console

Owner: Nova (agent-console-engineer). Mandatory reviewers: Vera (security), Quinn (QA). Related documents: ADR-004/005/006/008/011/013 in [DECISIONS.md](DECISIONS.md), [API.md](API.md#development-agent-console), and Vera's interview §4 (`docs/evidence/interviews/03-security-engineer-vera.md`).

The console is at `/agents`. Only the single platform **super_admin** can use it. In the console the owner can chat with any of the 15 **Team A development agents**. An agent can only **propose** a change. The owner reviews a server-computed diff and approves that exact proposal, and only then is it committed to GitHub as one fast-forward commit. Development agents never see hotel or guest data.

## Flow

```
Browser (/agents, super_admin)            Netlify Functions                     External
───────────────────────────────           ─────────────────────────────         ─────────────────────
POST /api/dev-agents/chat ───────────────▶ requireUser (JWT) + DB role check
                                           budget check (ADR-013, before call)
                                           GET ref + allow-listed files ───────▶ GitHub (read only)
                                           Messages API, tool propose_code_change ▶ Claude
                                           re-validate tool input: schema,
                                             allow-list, size, secret patterns,
                                             content security rules (codeSafety.ts)
                                           create_dev_proposal RPC  → Postgres (status pending,
                                             sha256 over canonical JSON, base commit, 24 h expiry)
◀──────────── reply + proposal summary
GET /api/dev-agents/proposals/:id ───────▶ fetch base files at base commit ────▶ GitHub (read only)
◀──────────── unified diff (server-computed)
type first 8 hash chars, click
POST …/:id/approve {sha256} ─────────────▶ GitHub configured? (503 if not; approval NOT consumed)
                                           re-validate stored payload (allow-list, secrets,
                                             content rules, canonical); again after consuming
                                           approve_proposal RPC: atomic, single-use, hash-bound
                                           GET ref; if branch moved: proposal files unchanged? else STALE
                                           GET commit → POST blobs → POST tree(base_tree)
                                           → POST commit(parents:[head]) → PATCH ref {force:false} ─▶ GitHub
                                           record_proposal_outcome (committed | stale | failed)
◀──────────── commit sha + link; deploy state "unverified" or "pending_verification"
GET …/:id/deploy ────────────────────────▶ Netlify API deploys?commit_ref (only if configured) ─▶ Netlify
```

## Components

| Piece | Path |
|---|---|
| Registry generator (ADR-004) | `scripts/build_dev_agent_registry.mjs` → `netlify/generated/dev-agents.json` (committed) |
| Functions | `netlify/functions/dev-agents.mts`, `dev-agent-chat.mts`, `dev-proposals.mts`, `dev-approve.mts` |
| Logic | `netlify/lib/devConsole/*.ts` (handlers, Claude, GitHub, diff, proposal schema/hash, store) |
| Allow-list | `netlify/lib/allowlist.ts` (port of Vera's example 03; denies itself) |
| Database | `supabase/migrations/20261216000001_dev_agent_console.sql` |
| UI | `src/routes/AgentsConsole.tsx`, `src/lib/devConsole.ts` |
| Tests | `netlify/lib/devConsole/*.test.ts`, `src/routes/AgentsConsole.test.tsx`, `supabase/tests/21_dev_console.sql`, `netlify/tests/live-dev-console.mts` |

**Registry.** Run `node scripts/build_dev_agent_registry.mjs` to regenerate it, or add `--check` to fail when the committed file is stale.
- Each agent's knowledge pack is its `knowledge/<id>/README.md` plus the `SKILL.md` of every assigned skill.
- Each file is capped at 6,000 characters and the whole pack at 24,000 characters.
- A cut is marked in the text (`[truncated: N of M characters kept]`) and also flagged as `knowledge_truncated`.
- No agent is truncated today.
- The generated file is `netlify/generated/…`. ADR-004 names `src/generated/dev-agent-registry.json`, but the registry is only read by Functions and holds the full prompts, which should not be in the browser bundle. ADR-004 needs a one-line update.

## Security controls

| Control | Where |
|---|---|
| super_admin only. The role is read from `profiles` on every request; a non-admin gets 403 | `authenticateSuperAdmin` in `handlers.ts`; RLS `private.is_super_admin()` on every `dev_*` table |
| No service-role key. Functions act as the user (ADR-011); all writes to proposals go through definer RPCs that re-check super_admin | migration 20261216000001 |
| Strict tool schema; model output is re-validated (unexpected fields, action enum, ≤5 files, ≤100 KB per file, ≤300 KB total) | `proposal.ts` |
| Path allow-list. It is checked at proposal time, before approval and after approval (before commit). The DB rejects traversal, `.env`, `.github`, `.claude`, `supabase`, `netlify` as defence in depth | `allowlist.ts`, `dev_create_proposal_impl` |
| Secret patterns (`sk-ant-`, `ghp_`, `github_pat_`, `sb_secret_`, private keys, JWTs) are rejected, with no placeholder exception | `secrets.ts` |
| The approval is bound to the SHA-256 of the exact stored canonical bytes. Postgres computes the hash itself. Approval is single-use (`update … where status='pending'`), expires after 24 h, and rejection is final | `dev_approve_proposal_impl`; SQL test 21 |
| One commit or none. The tree is built on top of `base_tree` and the ref is updated with `force:false`. A 409 or 422 marks the proposal `stale` and is never retried | `github.ts`, `commitApproved` |
| Stale rule. If the branch moved since the proposal, the commit goes ahead only if every proposed file still has the same blob SHA as at the base commit; otherwise the proposal is `stale` | `commitApproved` |
| Repository text is sent to Claude inside `<untrusted_repository_file>`. The rules say it is data, that the agent can only propose, and that it must never claim to have committed. Any wrapper-like tag inside the file (opening or closing, any case or spacing, also the full-width bracket) has its bracket replaced with `‹`, so a file cannot end its wrapper early (Vera L5) | `claude.ts`, `defangRepositoryText` in `handlers.ts` |
| Content security validation of every proposed file (Vera M5, see below). Runs at proposal time, on the detail view, before the approval is consumed and again on the exact approved payload | `codeSafety.ts`, `proposal.ts`, `revalidateFiles` in `handlers.ts` |
| The UI marks proposals that change `.ts`/`.tsx` with "Contains executable code — review carefully" and lists every validation reason when a proposal is refused | `AgentsConsole.tsx` |
| Audit: `dev_proposal.created/approved/approve_refused/rejected/expired/committed/stale/failed/deploy_state` in `audit_logs` | definer RPCs |
| Budget (ADR-013). A worst-case estimate is checked against `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` before every call, and usage is recorded in `ai_usage` (`agent_kind='dev'`) | `handlers.ts`, `models.ts` |
| Secrets never reach the browser. Responses return only booleans and the owner/repo/branch target | `config.ts#publicConfig` |

**Deviation to review (Vera).**
- The research doc and the skill say "head ≠ base → stale".
- Kai's task allows a commit when the branch moved but none of the proposal's files changed. The diff the owner approved is then still exactly what lands, and other agents commit often enough that the strict rule would make almost every proposal stale.
- The commit's parent is then the new head, not the base.

## Content security validation (Vera M5)

Owner decision (2026-12-14): `.tsx`, `.md` and `.json` stay editable "with strict path restrictions, security validation, diff previews, and mandatory human approval". Allow-listed TSX is bundled into the SPA and runs same-origin with the signed-in user's Supabase session, so the server refuses content, not only paths. Every reason names the file and, where possible, the line; the reasons never echo file content beyond an import specifier or JSON key.

**Code (`.tsx`, and any `.ts/.js` variant should the allow-list ever include one).** Refused:
- Network and exfiltration: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`, `postMessage`, workers/service workers/worklets, `Image`/`Audio`/`FontFace`, `new Request`, resource hints (`preinit`, `preload`, `preconnect`), CSS `url()`.
- Dynamic code: `eval`, `Function`/`new Function`, `constructor`, prototype/reflection APIs, dynamic `import()`, `import.meta`, `require()`, `setTimeout`/`setInterval` without an inline arrow function.
- Session and browser state: `window`, `globalThis`, `document` (so `document.cookie`), `navigator`, `localStorage`, `sessionStorage`, `indexedDB`, cookies, `self/top/parent/frames`, the global `location` (assignment or `location.href`), `window.open`/`open()`, `history.pushState`, `process.env`, and the words `supabase`, `access_token`, `refresh_token`, `getSession`.
- HTML/script injection: `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML`/`document.write`/`DOMParser`, `createElement`, `srcDoc`, script/iframe/object/embed/frame/base/meta/style/link/form elements (also as string literals), `formAction`, DOM escape hatches (`ownerDocument`, `defaultView`, `event.view`, `opener`).
- URLs: any absolute URL (`http(s):`, `ws(s):`, `file:`, `blob:`, `scheme://`), protocol-relative `//host`, `data:` URLs, javascript-scheme and vbscript-scheme URLs (also when split by whitespace or escapes). The only exception is an exact `href="…"` to one of two attribution links: `https://open-meteo.com/` (Open-Meteo's CC BY 4.0 attribution, required by CLAUDE.md) and `https://creativecommons.org/licenses/by/4.0/` (the licence it names).
- Obfuscation gadgets: `\u`/`\x` escapes, numeric HTML entities, `atob`/`unescape`/`fromCharCode`, `toString(36)`-style building, concatenated string literals, `.join("")`, calling a computed member (`obj[key](…)`).
- Imports other than: `react`, `clsx`, `lucide-react`; relative imports that resolve to `src/components/{dashboard,marketing,weather}/<Name>(.tsx)` or `src/components/ui`; and `import type` from other `src/` modules (erased at compile time). `react-dom` is refused because React 19's `preinit` can load a script and presentational components do not need portals. `lib/supabase`, auth, `devConsole`, `hotelAgents`, `pwa`, env modules and anything outside `src/` (for example `netlify/`) are never importable, not even type-only. Every `import` keyword and every `from "…"` must belong to a recognised static import or re-export statement, so imports cannot be hidden in comments or split statements.

**Code: tokenizer pass (added 2026-12-14 after Vera's verified bypasses).** A fail-closed TS/TSX tokenizer builds a "code view" with comments, string and template text, regex bodies and JSX text blanked. A file it cannot tokenise (unterminated string/comment/template, unbalanced braces or JSX, `<T,>` generic arrows) is refused. Also refused:
- Computed member access whose key is not empty, an integer, a plain string/template literal without interpolation, or a simple identifier or dotted path (optionally `± integer`). This blocks `` el[`${o}Document`] ``, `obj["fe" + k]` and `obj[f()]`. A variable key is also refused on DOM, event, global and built-in roots (`current`, `target`, `window`, `Object`, `React`, …), after another computed access, after a call or cast, and after `!`. Literal keys naming navigation, window or DOM properties (`w["location"]`, `w['open']`, `x["constructor"]`) are refused.
- Template literals whose interpolation is glued to letters or digits (`` `${fe}tch` ``, also `` `${n}px` ``), adjacent interpolations (`` `${a}${b}` ``) and tagged templates (`String.raw`).
- In the code view: `location` anywhere; `open(`; `Object.keys/entries/values/getOwnPropertyNames/getOwnPropertyDescriptor(s)`, and `Object[...]`; `for...in`; `self/top/parent/frames/opener/window/globalThis/document/ownerDocument/defaultView` as identifiers; `*Storage`; `this`; `any` and `as unknown`; refs (`useRef`, `ref=`, `forwardRef`, `cloneElement`, `Children`); event targets and DOM traversal (`target` except the JSX attribute `target=`, `currentTarget`, `nativeEvent`, `parentNode`, …); string-building helpers (`concat`, `replace`, `split`, `reverse`, `substring`, `charAt`, `padStart`, `repeat`, `normalize`); `+`/`+=` next to a string literal; URL attributes built from interpolated templates; and `.src =`/`.href =`/`.cookie =` assignments.
- In the raw text: `auth-token`, `sb-`, `xStorage`/`${x}Storage`, `@ts-ignore/@ts-expect-error/@ts-nocheck`, and `.join(...)` unless the separator is a literal containing whitespace.
- Inside any string, template or regex literal (case-insensitive, whitespace removed): `fetch`, `constructor`, `prototype`, `ownerdocument`, `defaultview`, `globalthis`, `localstorage`, `sessionstorage`, `auth-token`, `supabase`, `cookie`, `innerhtml` and similar. This blocks `"xfetchx".slice(1, -1)`.

UI copy such as "Prime location" or "top floor" in JSX text or string literals is no longer refused. The old raw-text `location` rule was replaced by the code-view rule and the literal-key rule.

Known false positives:
- `` `${n}px` ``: pass numbers in `style` instead.
- `grid[r][c]`, and `(typeof X)[number]` / `Props["a"][number]` in types: use a named type alias.
- `useRef`, `e.target.value` and `items.reduce`-free string assembly: none of these are needed by presentational components.
- Words such as `parent` or `top` used as variable or prop names.

**JSON (`public/content/**/*.json`).** Must parse; at most 50,000 bytes, 12 levels, 5,000 values and 5,000 characters per string; the top level is an object or array. Keys `scripts`, any `*dependencies`, `overrides`, `resolutions`, `workspaces`, `packageManager`, `engines`, `bin`, `exports`, `imports`, `publishConfig`, `pnpm`, `__proto__`, `constructor`, `prototype` are refused anywhere. Tool/package file names (`package.json`, `package-lock.json`, `tsconfig*.json`, `manifest.json`, …) are refused even inside the allowed folder; the root `package.json` is already denied by the path allow-list (`allowlist.ts` DENY, unit-tested). String values may not contain script markup or event handlers and may not be `javascript`/`vbscript`/`data`/`file`/`blob`, `http:` or protocol-relative URLs (after decoding entities and percent-encoding).

**Markdown (`docs/**/*.md`, `public/content/**/*.md`).** Refused: raw script, iframe, frame, object, embed, applet, form and input controls, base, meta, link, style, svg, math, template and noscript tags (anywhere, including code blocks); `on…=`/`formaction`/`srcdoc` attributes; javascript-scheme and vbscript-scheme URLs anywhere (also entity-encoded); `data:`/`file:`/`blob:` targets in Markdown links, reference definitions, autolinks and HTML URL attributes. Measured false positives on the current repository: 3 of 34 `docs/**/*.md` files mention such tags in backticks and would be refused if an agent proposed an edit to them.

**Anything else** is refused ("file type is not supported").

**Limits.** These are conservative static checks: regular expressions on the raw text plus the tokenizer pass above. They are a defence-in-depth layer and **not a sandbox**. False positives are accepted. Static checks cannot be complete. Verified residual bypass (2026-12-14): build `"constructor"` one character at a time from an innocuous array with `k = k + L[i]`, then index an ordinary imported function with a plain identifier key (`useState[k]`). The checker accepts this and it reaches the Function constructor. Other runtime string assembly that avoids the listed helpers works the same way. Only an AST/type-aware check, or removing executable `.tsx` from the allow-list, would close this class. Mandatory super_admin review of the server-computed diff, the executable-code warning, the path allow-list, the secret scan and the single-use, hash-bound approval all remain required. Changes to `codeSafety.ts` need Vera's review; it cannot be edited through the console (`netlify/**` is denied).

## Environment variables (Netlify UI, Functions scope)

| Variable | Required | Notes |
|---|---|---|
| `AI_LIVE_ENABLED` | for chat | Must be exactly `true` to allow any Claude call. **Default off** (owner decision, ADR-013): while off, the API returns `503 ai_not_configured` with the reason `live_ai_disabled`, and no request is sent |
| `ANTHROPIC_API_KEY` | for chat | Secret. If it is missing, the API returns `503 ai_not_configured` (`missing_api_key`) and the UI shows the same message |
| `AI_USAGE_SIGNING_SECRET` | for chat | Secret, at least 32 characters. Signs every usage record (ADR-016); the same value goes into Supabase Vault with `supabase/manual/set-ai-usage-signing-secret.sql`. Missing → `503` (`missing_signing_secret`) |
| `GITHUB_TOKEN` | for approve | Secret. Fine-grained, this repository only, Contents read/write, Metadata read, **no Workflows**, with an expiry |
| `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` | for approve | `Drobens3` / `HotelSync` / `main` (ADR-008). If missing, the API returns `503 github_not_configured` |
| `NETLIFY_API_TOKEN`, `NETLIFY_SITE_ID` | optional | Used for verified deploy status. Without them the state is always reported as `unverified` |
| `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` | optional | Default 50 (US$0.50/day, the owner's cap, ADR-013). The cap is platform-wide for development agents and resets at the UTC day boundary |
| `ANTHROPIC_API_URL`, `GITHUB_API_URL`, `NETLIFY_API_URL` | **tests only** | Point the code at local mock servers. Honoured only for loopback addresses (`127.0.0.1`, `localhost`, `[::1]`); any other value is ignored. Leave them unset in production |

## Enabling it for the demo

1. Sign up, then promote the account with `supabase/manual/promote-super-admin.sql` in the Supabase SQL editor.
2. In Netlify, set the variables above and mark the tokens as secret. Never paste them into chat (see `docs/ENVIRONMENT.md`).
3. Kai wires the route `/agents` → `AgentsConsole` under `RequireSuperAdmin`, and adds `"prebuild": "node scripts/build_dev_agent_registry.mjs"`.
4. Check branch protection on `main`. If pull requests are required, the ref update fails (shown as stale/failed) and the owner decides what to do (ADR-008). Protections are never bypassed.
5. Run a small test, for example "Update docs/console-demo.md with a short note". Check the diff, type the hash prefix, approve, open the commit link, then click "Check deploy status".

## Cost

| Model | Price (input / output per MTok) |
|---|---|
| Opus | $4 / $20 |
| Sonnet | $2 / $10 |
| Haiku | from $0.10 / $0.50 |

Source: `docs/research/claude-api.md`. The system prompt plus the knowledge pack is about 20–25k characters, roughly 6k tokens.

A typical Opus turn costs about 6k × $4 + 2k × $20 per MTok ≈ **$0.064**. The pre-call check uses a worst case (characters ÷ 3, full `max_tokens`), so the US$0.50/day default (ADR-013, the owner's cap) allows about 6–7 Opus turns a day. Each call reserves its worst case (about $0.08 for a full Opus turn) in the database before it is sent, and settles to the real cost afterwards.

Pricing assumptions:
- Cache writes are counted at 1.25 × input. This is an assumption: the research doc does not give the multiplier.
- Cache reads are counted at 10 %.
- The Claude Console workspace spend limit remains the hard backstop.

## Limits and upgrade path

- **Response time.** Chat is synchronous: `max_tokens` is 2000 and requests abort after 50 s, which fits the 60 s sync limit (`docs/research/netlify.md`). Proposals therefore stay small, a few KB per file.
- **Upgrade path for larger changes:**
  1. Move the Claude call into a background function (`config.background: true`, 15 min) that writes the reply and proposal to `dev_agent_messages` / `dev_change_proposals`.
  2. Have the UI poll the conversation.
  3. Raise `max_tokens`.
  4. Optionally stream (SSE) for interactive chat.
- **Retries.** Claude calls are not retried automatically: a retry could exceed the 60 s limit, so the user retries. A 429 response or a spend-cap error is shown as `ai_rate_limited`.
- **One proposal per reply.** History is sent as plain text, without replaying `tool_use` blocks.
- **Concurrency.** Two simultaneous chats can both pass the budget check, so the cap can be exceeded by at most one call's cost.

## Verification status

- **Verified locally:**
  - Unit tests and component tests (vitest).
  - SQL tests.
  - A live run against the real local Supabase stack. It used a real super_admin promoted with the manual script and then demoted; Claude and GitHub were **mocked**.
- **Not verified:**
  - A real Claude API call (needs `ANTHROPIC_API_KEY`).
  - A real GitHub commit (needs a fine-grained token). The exact 409/422 bodies for a non-fast-forward update are still inferred.
  - The Netlify deploys API response fields `commit_ref` and `deploy_ssl_url`. These are read defensively; the OpenAPI spec could not be fetched.
  - Behaviour on a hosted Netlify deploy.
