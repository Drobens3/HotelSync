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
                                             allow-list, size, secret patterns
                                           create_dev_proposal RPC  → Postgres (status pending,
                                             sha256 over canonical JSON, base commit, 24 h expiry)
◀──────────── reply + proposal summary
GET /api/dev-agents/proposals/:id ───────▶ fetch base files at base commit ────▶ GitHub (read only)
◀──────────── unified diff (server-computed)
type first 8 hash chars, click
POST …/:id/approve {sha256} ─────────────▶ GitHub configured? (503 if not; approval NOT consumed)
                                           re-validate stored payload (allow-list, secrets, canonical)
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
| Repository text is sent to Claude inside `<untrusted_repository_file>`. The rules say it is data, that the agent can only propose, and that it must never claim to have committed | `claude.ts` |
| Audit: `dev_proposal.created/approved/approve_refused/rejected/expired/committed/stale/failed/deploy_state` in `audit_logs` | definer RPCs |
| Budget (ADR-013). A worst-case estimate is checked against `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` before every call, and usage is recorded in `ai_usage` (`agent_kind='dev'`) | `handlers.ts`, `models.ts` |
| Secrets never reach the browser. Responses return only booleans and the owner/repo/branch target | `config.ts#publicConfig` |

**Deviation to review (Vera).**
- The research doc and the skill say "head ≠ base → stale".
- Kai's task allows a commit when the branch moved but none of the proposal's files changed. The diff the owner approved is then still exactly what lands, and other agents commit often enough that the strict rule would make almost every proposal stale.
- The commit's parent is then the new head, not the base.

## Environment variables (Netlify UI, Functions scope)

| Variable | Required | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | for chat | Secret. If it is missing, the API returns `503 ai_not_configured` and the UI shows the same message |
| `GITHUB_TOKEN` | for approve | Secret. Fine-grained, this repository only, Contents read/write, Metadata read, **no Workflows**, with an expiry |
| `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` | for approve | `Drobens3` / `HotelSync` / `main` (ADR-008). If missing, the API returns `503 github_not_configured` |
| `NETLIFY_API_TOKEN`, `NETLIFY_SITE_ID` | optional | Used for verified deploy status. Without them the state is always reported as `unverified` |
| `AI_DAILY_BUDGET_CENTS_DEV_AGENTS` | optional | Default 500 ($5/day, ADR-013 proposal). The cap is platform-wide for development agents and resets at the UTC day boundary |
| `ANTHROPIC_API_URL`, `GITHUB_API_URL`, `NETLIFY_API_URL` | **tests only** | Point the code at local mock servers. Leave them unset in production |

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

A typical Opus turn costs about 6k × $4 + 2k × $20 per MTok ≈ **$0.064**. The pre-call check uses a worst case (characters ÷ 3, full `max_tokens`), so the $5/day default allows about 50–70 Opus turns.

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
