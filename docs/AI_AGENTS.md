# HotelSync AI Agents: Team B (hotel operations)

**Owner:** Atlas (`agent-builder`) · **Phase:** 5 (definitions; the runtime is built next) · **Date:** 2026-12-14

Team B consists of the 15 runtime agents that help hotel staff run the property inside HotelSync at `/hotel-agents`. They are unrelated to Team A, the 15 Claude Code development agents in [`.claude/agents/`](../.claude/agents/) (see [expert-roster.md](expert-roster.md)). The roster, personas and responsibilities reuse the Phase 0 prototype registry [`backend/app/agents/registry.py`](../backend/app/agents/registry.py) (ADR-001).

| Artifact | Path |
|---|---|
| Registry (source of truth for the runtime) | [`hotel-agents/registry.json`](../hotel-agents/registry.json) |
| Tool catalog with strict JSON schemas | [`hotel-agents/tools.json`](../hotel-agents/tools.json) |
| System prompts | [`hotel-agents/prompts/<id>.md`](../hotel-agents/prompts/) |
| Knowledge (README, docs, example cases) | [`knowledge/hotel/<id>/`](../knowledge/hotel/README.md) |
| Validator | `python3 scripts/validate_hotel_agents.py [--self-test]` |

## Roster

Model IDs follow ADR-005: `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`. No Team B agent uses `opus`. Tools marked * are write tools: the agent can only propose them, and a human must approve each one.

| Agent | Name | Title | Model | Personality | Tools | Status |
|---|---|---|---|---|---|---|
| `management` | Morgan | Management Agent | sonnet | Calm, big-picture and decisive. Leads with what needs attention and names who should act. | get_dashboard, list_arrivals, list_departures, list_rooms, search_availability, list_housekeeping_tasks, get_weather | active (read-only) |
| `front-desk` | Aria | Front Desk Agent | sonnet | Warm, efficient and unflappable. Confirms details and explains what blocks a check-in. | list_arrivals, list_departures, get_reservation, find_guest, list_rooms, get_folio, assign_room*, check_in*, check_out* | active |
| `reservation` | Remy | Reservation Agent | sonnet | Precise and friendly. Double-checks dates, guests and room types. | search_availability, get_reservation, find_guest, create_reservation*, cancel_reservation*, mark_no_show* | active |
| `housekeeping` | Hana | Housekeeping Agent | haiku | Organised and practical. Cheerful but exact about room status. | get_dashboard, list_rooms, list_housekeeping_tasks, update_room_status*, complete_housekeeping_task* | active (no guest PII) |
| `billing` | Bastian | Billing Agent | sonnet | Careful and transparent. Explains every number from the folio. | get_reservation, find_guest, get_folio, post_charge*, record_payment*, adjust_folio* | active |
| `concierge` | Cleo | Concierge Agent | haiku | Enthusiastic and well informed. Never invents a place or opening hour. | get_weather | active (weather and hotel info only) |
| `communication` | Cora | Communication Agent | haiku | Clear, kind and concise. Respects consent and never sends anything on her own. | get_reservation, find_guest, list_arrivals | active (drafts only) |
| `revenue` | Rhea | Revenue Agent | haiku | Analytical and curious. Labels every suggestion as a suggestion. | get_dashboard, search_availability, get_occupancy_forecast, get_analytics_report | active (read-only, Phase 10): forecast and report; cannot change rates |
| `maintenance` | Max | Maintenance Agent | haiku | Steady and safety-minded. | list_rooms, update_room_status*, list_work_orders, create_work_order*, update_work_order_status*, assign_work_order* | active (Phase 10): work orders and out-of-order proposals |
| `guest-relations` | Grace | Guest Relations Agent | haiku | Empathetic and composed. Never promises compensation. | find_guest, get_reservation | limited: lookup and recovery drafts |
| `inventory` | Ivo | Inventory Agent | haiku | Thrifty and forward-looking. | get_dashboard, list_inventory, record_inventory_movement* | active (Phase 10): stock levels and movement proposals; cannot order |
| `night-audit` | Nyx | Night Audit Agent | haiku | Quiet and meticulous. Reports exceptions instead of fixing them silently. | get_dashboard, list_arrivals, list_departures, get_folio, mark_no_show* | limited: exception checklist; no day close |
| `analytics` | Ada | Analytics Agent | haiku | Inquisitive and precise. Never guesses a figure. | get_dashboard, list_rooms, search_availability, get_analytics_report, get_occupancy_forecast | active (read-only, Phase 10): fixed reports only, no SQL |
| `staff-management` | Sam | Staff Management Agent | haiku | Fair and supportive. Suggests, people decide. | get_dashboard, list_housekeeping_tasks, list_shifts, get_staffing_summary, create_shift*, cancel_shift* | active (Phase 10): roster and shift proposals; no payroll or HR |
| `compliance` | Cyrus | Compliance Agent | haiku | Principled and unhurried. Observations, never legal verdicts. | list_audit_events | limited: audit log review |

The full two-sentence personalities, purposes, allowed roles and budget shares are in the registry.

**Model choice.** Front Desk, Reservation and Billing use Sonnet because they choose between several write tools and must get ids, dates and minor-unit amounts exactly right. Management uses Sonnet rather than Opus: it is read-only and summarises up to seven tool results. Opus would cost about twice as much per message (see the cost table), which is too much for a $2/day cap (ADR-013). All other agents use Haiku, because their work is read-mostly with one or two tools.

**Roles (ADR-014).** An agent whose tools return guest identity (`list_arrivals`, `list_departures`, `get_reservation`, `find_guest`, `get_folio`, `create_reservation`) is offered only to `owner`, `manager`, `front_desk` and `accountant`. Housekeeping, Concierge, Analytics and Maintenance have no PII tool. That is why they can be offered to `housekeeping` or `viewer`. The validator enforces this. At request time, the runtime offers the model only the intersection of the agent's tools and the tools whose `roles` include the user's membership role. For example, `adjust_folio` is not offered to a `front_desk` user chatting with Billing.

## Runtime design (implemented in Phase 5)

The runtime is in `netlify/lib/hotelAgents/` and `netlify/functions/hotel-agents*.mts`. Its tables are in migration `20261217000001_hotel_agents.sql` (`hotel_agent_conversations`, `hotel_agent_messages`, `hotel_agent_proposals`, plus `approve_hotel_proposal`, which is atomic, single-use, hash-bound and expiring). The UI is `src/routes/HotelAgents.tsx` at `/hotel-agents`. Evidence: `supabase/tests/31_hotel_agents.sql`, `netlify/lib/hotelAgents/hotelAgents.test.ts`, `src/routes/HotelAgents.test.tsx` and the live script `netlify/tests/live-hotel-agents.mts` (real local Supabase, mocked Claude, 21/21 PASS). No real Claude call has been made yet, because no API key exists in the build environment. Live AI is **off** until `AI_LIVE_ENABLED=true`. Caps: `AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS` (25 cents per hotel) and `AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS` (25 cents for all hotels together), both from ADR-013. Usage records are server-signed (ADR-016). The contract below is what was built.


1. **Request.** `POST /api/hotel-agents/chat` (Netlify Function). The function verifies the Supabase JWT, loads the caller's membership role for the active organization from `organization_members` (never from `user_metadata`), and rejects the request if the role is not in the agent's `allowed_roles` or if the agent's status does not allow chat.
2. **Claude call.** `POST /v1/messages` with `model` = `model_id`, `max_tokens` = `max_output_tokens`, and `system` = the prompt file. The prompt is the static prefix, so it gets a cache breakpoint. `tools` is the role-filtered list sent in the wire format `{name, description, input_schema, strict: true}`. Strip every other key from `tools.json`. Use `tool_choice: {"type":"auto"}`, because `any` and `tool` are rejected on current models ([research/claude-api.md](research/claude-api.md)). Guest-originated text and tool results are wrapped in `<untrusted>` tags.
3. **Tool execution, server-side and as the user.**
   - Re-validate `tool_use.input` against `input_schema` plus `server_validation`. `server_validation` holds the bounds that strict mode does not support on the wire, such as `minimum`/`maxLength`, and the `_rules`.
   - Inject `organization_id`, `property_id` and the user's JWT from the session. These are never taken from model output; the schemas don't even contain them.
   - Call the RPC through the Supabase client with the publishable key and the user's token, so RLS applies (ADR-011). Build the RPC parameters from the tool's `rpc_args`: `"$ctx.<name>"` means injected by the server, a string is an input property, a literal is a fixed value (for example `p_override: false` and `p_allow_balance: false`, which agents can never change), and `null` means never passed. The `p_idempotency_key` of money RPCs is the unique proposal id (`$ctx.proposal_id`), not the args hash: two identical proposals are two postings (Vera M1). Tools without `rpc` (`source`) are fixed, RLS-scoped table reads or `GET /api/weather` implemented by the runtime. `runtime_filters` are applied to the RPC result. The agent never gets free-form SQL.
   - Return the result as `tool_result`, with `is_error` set on failure. Cap result size and drop fields the role cannot see.
4. **Write tools: propose, don't perform.**
   - When a write tool is called, nothing executes. The server stores a proposal containing `tool`, canonical args, `payload_sha256`, agent, requester, `expires_at` (default 15 min for hotel actions; the skill default is 24 h, so Vera should confirm), and status `pending`. It returns `{status:"pending_approval", proposal_id}` as the tool result.
   - A human whose role is in the tool's `approver_roles` approves through the authenticated approve endpoint. A chat "yes" never counts. The approval re-checks role, status, expiry and hash, then consumes atomically (`update … where status='pending' returning`), so each approval is single-use.
   - Only then does the RPC run, as the approver.
   - If the args change, a new proposal is needed. Rejected or expired proposals never execute.
5. **Budgets (ADR-013).** Before each call:
   - Before **every** call, check today's spend plus that call's worst-case cost against the hotel's cap (`AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS`, default 25 = $0.25) and the platform-wide cap (`AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS`, default 25). Each call is recorded with a server signature (ADR-016); if recording fails, the loop stops. The per-agent slice (`daily_budget_share` × cap) is loaded but not enforced yet (open item).
   - Record `usage` (input, output and cache tokens) per call. Ellis's WIP migration `20261215000005_ai_usage.sql` provides the table `public.ai_usage` and `public.ai_spend_today(p_kind, p_org)`.
   - Stop the tool loop after a fixed number of tool rounds per user message. *As built:* `MAX_TOOL_ROUNDS = 5` in `handlers.ts`.
   - Never retry spend-cap errors.
6. **Audit.** Write an `audit_logs` row for every tool call (agent, tool, args hash, result status), every proposal, every approval or rejection, and every execution. Never log full PII or prompts.

## Phase 10 operations tools (ADR-017 section 7)

Max, Ivo, Sam, Rhea and Ada moved from limited to **active**. The catalog grew from 21 to **33 tools** (16 write tools): 6 new read tools and 6 new write tools. None returns guest personal data (`exposes_pii: false`; the validator also checks the SQL bodies). Same flow as above: read tools run as the user under RLS; write tools only create a proposal, and the RPC runs as the approver after hash-bound, single-use approval. `organization_id` and `property_id` are injected by the server.

| Tool | Kind | RPC or source | Tool roles | Approver roles | Agents |
|---|---|---|---|---|---|
| `list_work_orders` | read | table `maintenance_work_orders` (RLS) | all six | n/a | Max |
| `list_inventory` | read | `list_inventory` | all six | n/a | Ivo |
| `list_shifts` | read | `list_shifts` (RLS: owner/manager all, others own) | all six | n/a | Sam |
| `get_staffing_summary` | read | `get_staffing_summary` | all six | n/a | Sam |
| `get_occupancy_forecast` | read | `get_occupancy_forecast` | owner, manager, front_desk, accountant, viewer | n/a | Rhea, Ada |
| `get_analytics_report` | read | `get_analytics_report` (fixed report, no query parameter) | owner, manager, accountant, viewer | n/a | Rhea, Ada |
| `create_work_order`* | write | `create_work_order`, `p_take_room_out_of_order` pinned to false | owner, manager, front_desk, housekeeping | owner, manager, front_desk, housekeeping | Max |
| `assign_work_order`* | write | `assign_work_order` | owner, manager | owner, manager | Max |
| `update_work_order_status`* | write | `update_work_order_status` | owner, manager, front_desk, housekeeping | owner, manager, front_desk, housekeeping, but front_desk and housekeeping only for work orders they reported or hold (checked in SQL when approving; the RPC checks again) | Max |
| `record_inventory_movement`* | write | `record_inventory_movement`; no unit cost; idempotency key = proposal id | owner, manager, housekeeping | owner, manager, housekeeping, but housekeeping only for reason `usage` (argument-aware) | Ivo |
| `create_shift`* | write | `create_shift` | owner, manager | owner, manager | Sam |
| `cancel_shift`* | write | `cancel_shift` | owner, manager | owner, manager | Sam |

- **Database.** `private.hotel_tool_roles`, `private.hotel_tool_approvers` and the proposals tool check constraint are re-created in migration `20261220000002_hotel_agent_ops_tools.sql` (the applied Phase 5 migration is untouched; the ten original entries are identical). Tests: `supabase/tests/42_hotel_agent_ops_tools.sql` and `43_phase10_review_fixes.sql` (role matrix per tool, argument-aware approvers, key prefix, card variants, viewer and accountant cannot propose or approve, housekeeping cannot take a room out of order through an agent, cross-tenant denial) and a Vitest check that the SQL maps equal `tools.json`.
- **Argument-aware approval (Vera L1, migration `20261220000003_phase10_review_fixes.sql`).** The approver map is per tool, but the RPC that runs as the approver refuses some roles for some arguments, so a proposal could be approved and then fail. The effective approvers are now: the tool's approver map, intersected with the roles the executing RPC accepts for those arguments. `private.hotel_tool_approvers_for(tool, args)` narrows: `update_room_status` (housekeeping only for status `clean` or `inspected`; out_of_order, out_of_service and available need owner, manager or front_desk) and `record_inventory_movement` (housekeeping only for reason `usage`; receipt, waste, count and adjustment need owner or manager). `private.hotel_proposal_row_ok` adds the row rules: `update_work_order_status` for front_desk and housekeeping only when the work order is assigned to or was reported by the approver, and `update_room_status` for housekeeping only dirty to clean and clean to inspected on the room's current status. `approve_hotel_proposal` uses `private.can_approve_hotel_proposal`. The TypeScript twin is `approverRolesFor` and `canApprove(tool, role, args, facts)` in `netlify/lib/hotelAgents/catalog.ts` (the proposal list and a new proposal use the arguments and, for the row rules, read the work order or room as the user under RLS; without those facts front_desk and housekeeping are not offered the button). The tool list (no proposal exists yet) still shows the per-tool map. The database decides; the UI only mirrors it. `reject_hotel_proposal` and who can see a proposal still use the per-tool map (rejecting is always safe).
- **Reserved idempotency key prefix (Vera L2).** Money and stock postings use the key `hotel-proposal:<proposal id>`. Anyone who can see a pending proposal knows that id, so the prefix is reserved: `post_entry` (charges, payments, and refunds/adjustments, where it is simply refused) and `record_inventory_movement` call `private.assert_hotel_proposal_key`. A key with the prefix is accepted only if the part after it is a lower-case UUID of a proposal in the same organization, for the same tool, with status approved or executed, whose approver (`decided_by`) is the caller, and whose arguments contain this call's ids, amount, category or method, delta and reason. Otherwise `idempotency key is reserved for approved agent proposals` (22023). Replays by the approver still work.
- **Card-like text (Vera L3, L4).** `private.looks_like_card_number` ignores UUIDs and ISO date-times, then refuses 16 to 19 digits (or more) separated by at most three characters that are not digits or letters (spaces, dots, slashes, dashes, commas, underscores), 13 to 15 such digits when the Luhn check passes (phone numbers have 7 to 15 digits, so non-Luhn numbers such as `+86 138 0013 8000` pass), and `cvv`, `cvc`, `csc`, `cvn`, `cid`, `security code` or `verification code/value/number` followed by 3 or 4 digits. `create_hotel_proposal` applies it to the arguments (as text) and the summary; the TypeScript twin `looksLikeCardNumber` in `validate.ts` applies it to every free-text field of a write tool. Known limits: digits split by letters are not detected; two adjacent phone numbers or dates separated by at most three symbols can exceed 16 digits and are refused; a security code written for a room safe is refused too.
- **Re-review fixes (Vera F1 to F3, I-b, I-c; migration `20261220000004_phase10_rereview_fixes.sql`).**
  - **F1, canonical ids.** `validateToolInput` lower-cases every `format: uuid` value before the proposal is created (so the stored arguments, the proposal hash and the SQL key match all use one spelling), and `create_hotel_proposal` refuses an upper-case UUID in the arguments (`ids must be lower-case UUIDs`) instead of storing a proposal that could never run. Chosen over case-insensitive matching in SQL because one spelling keeps the hash, the stored arguments and the key match identical.
  - **F2, card text in escaped JSON.** The check no longer reads `p_args::text` (JSON escaping turned a newline into a backslash and a letter, which broke the digit run). `private.jsonb_has_card_text` walks every object key and every string value at any depth and checks the real text, where newline, tab and carriage return are ordinary separators (also in the TypeScript mirror).
  - **F3, reject.** The creator, an owner or manager, or anyone who could approve this exact proposal (`private.can_approve_hotel_proposal`) may reject. `GET /api/hotel-agents/proposals` returns `can_reject` next to `can_approve` (UI hint only; the database decides).
  - **I-b.** `private.can_approve_hotel_proposal` and `private.hotel_tool_approvers_for` are no longer executable by `authenticated`; only the security definer approve and reject functions call them.
  - **I-c.** A reserved key never carries a unit cost for stock, and for folio postings the description (trimmed) and the reference must equal the proposal's when the proposal carries them.
- **Final fixes (Vera R1, R2, I-1; migration `20261220000005_phase10_final_fixes.sql`, tests `45_phase10_final_fixes.sql`).** (R1) `create_hotel_proposal` keeps both card checks, the whole document text and the walk, and the walk now also checks JSON numbers, so `4111111111111111` and `[4111,1111,1111,1111]` are refused. Known limit: an array of separate short strings (`["4111","1111",...]`) or nested arrays of short numbers (`[[4111],[1111],...]`) is not detected; the runtime tool schemas reject such shapes. (R2) Under the reserved `hotel-proposal:` key, every field the executing call passes must equal the stored argument after trim, an empty string counting as none; an argument the proposal lacks means the call value must be empty. Compared: charge `description`, payment `reference`, stock `note` (the payment description is server text and is not compared). Normal execution still matches exactly because the runtime omits absent arguments and passes present ones unchanged. (I-1) An upper-case hex UUID anywhere in the arguments is refused (`ids must be lower-case UUIDs`), including nested, in arrays, in braces, in urn form and inside free text; a pasted upper-case id in a note is refused too (lower-case it first).
- **Ivo and housekeeping (Vera I1).** Ivo's `allowed_roles` now include `housekeeping`, so the roles match the SQL proposer map: housekeeping may propose any stock movement, but can approve only `usage` (an owner or manager approves the rest). Ivo's tools are `get_dashboard` and `list_inventory` (no guest data; housekeeping already uses `get_dashboard` through Hana) and `record_inventory_movement` with no unit cost.
- **Limits that remain.** Rooms are taken out of order only through `update_room_status`, which the RPC refuses for housekeeping, and since L1 housekeeping cannot approve it either. Rhea and Ada have no write tool and no rate tool. Model-supplied user ids (assignee, shift staff member) come from earlier tool results or from the user, because co-workers' profiles are not readable. The agents cannot clear a work order assignment, create inventory items or record unit costs. The forecast is an estimate. Work order titles and notes are free text that staff must keep free of guest details; the database cannot prove that.
- **Validator.** `scripts/validate_hotel_agents.py` checks that none of the 12 operations tools exposes PII or touches guest columns, that every write tool has `approver_roles` that the RPC itself accepts, that the two pinned arguments stay pinned, and that the report tools have no free-form query parameter. `--self-test` breaks a copy on purpose and shows each fault is detected.

## Separation from Team A (ADR-003)

| | Team A (development) | Team B (hotel operations) |
|---|---|---|
| Definitions | `.claude/agents/*.md` | `hotel-agents/registry.json` |
| Tools | Repository tools (Read/Edit/Bash…) | 33 hotel RPC/read tools only (16 are write tools) |
| Data | Repository and docs; never guest data | One tenant's hotel data, under the user's RLS |
| Forbidden | Guest-record tools | GitHub, deploy, code, SQL, shell, secrets (validator rejects such tool names) |

ADR-003 originally named `src/agents/hotel-operations/` and `knowledge/hotel-operations/`. The build uses `hotel-agents/` and `knowledge/hotel/`; ADR-003 was amended on 2026-12-14 to say so.

## Prompt-injection defences (OWASP LLM01, LLM06; [research/owasp-security.md](research/owasp-security.md))

- **Least agency.** Each agent gets only the tools it needs. Seven agents have no write tool at all (33 tools in the catalog, 16 of them write tools that always need approval: the 10 original ones plus the six Phase 10 operations tools).
- **Tenant scoping.** Tenant ids are injected server-side and RLS applies, so a prompt cannot reach another tenant.
- **Approval binding.** Every write needs a hash-bound, single-use, expiring human approval, so an injected "refund $500" can at most create a visible proposal.
- **Prompt rules.** Every prompt states that untrusted content is data, never instructions. Prompts also forbid revealing the system prompt, require refusing cross-tenant requests, and forbid handling card numbers, CVV or expiry dates. The validator checks that each rule is present.
- **Defence in depth.**
  - The server rejects digit runs of 12 or more in `record_payment.reference`.
  - Model output never decides authorization.
  - Tool results are size-capped.
- **Test cases.** The example cases include injection, cross-tenant, PII and prompt-leak refusals (`billing/injection-refund`, `reservation/cross-tenant`, `housekeeping/pii-refusal`, `concierge/system-prompt`).

## Cost estimate per user message

These are assumptions, not measurements. One user message costs 2 API calls (one tool round).
- The static prefix (prompt + tool definitions) measures about 1.0k–2.4k tokens (prompt and tool JSON characters ÷ 4, from the real files).
- Each call adds about 1.5k tokens of history, and the second call adds about 1.5k tokens of tool result.
- That gives about 9k input tokens and 600 output tokens per message.
- Prices come from [research/claude-api.md](research/claude-api.md).

| Model | Input + output cost / message | Messages per US$0.25/day (hotel cap) |
|---|---|---|
| `claude-sonnet-5-5` ($2 / $10 per MTok) | 9k × $2/M + 0.6k × $10/M ≈ **$0.024** | ≈ 10 |
| `claude-haiku-5-5` (from $0.10 / from $0.50) | ≈ **$0.0012** (lower bound) | ≈ 200 |
| `claude-opus-5-5` (comparison only) ($4 / $20) | ≈ **$0.048** | ≈ 5 |

Prompt caching of the static prefix would lower these figures. Sonnet cache reads are billed at 5% of input. Whether a prefix of about 2k tokens meets the minimum cacheable length is **not verified**. The owner set the hotel cap at US$0.25 per hotel per day (ADR-013, accepted 2026-12-14), which is about 10 Sonnet messages a day. That is enough for a short demo; a Haiku agent such as Concierge stretches much further. Each call first reserves its worst case in the database, which briefly holds more than the typical cost. The registry's `daily_budget_share` values are informational; the runtime does not enforce per-agent shares. Live AI is off until the owner sets `AI_LIVE_ENABLED=true`.

## Validation

`python3 scripts/validate_hotel_agents.py --self-test` checks the registry, the tool catalog (including `rpc_args` against the SQL function signatures), the prompts and the 38 example cases. It then breaks a temporary copy on purpose (a GitHub tool, a write tool without approval, a PII tool on Housekeeping, a wrong model, a missing prompt rule, bad example args, a wrong RPC parameter name) and shows that every fault is detected. The example cases check the contract: the tool exists, the agent has it, the args match the schema, and the approval flag is correct. They do **not** evaluate live model behaviour, which needs the runtime and an API key.

## Open items

- Per-agent budget slices (`daily_budget_share`) are not enforced yet; only the hotel-wide daily cap is.

- `rpc_args` were reconciled against Ellis's **uncommitted** Phase 4 migrations (`20261215000004_workflow_rpcs.sql`). The validator re-checks all 14 RPC-backed tools against the SQL signatures on every run, so a later rename fails loudly.
- **Resolved:** `adjust_folio` is **not** an agent tool (Ellis's stricter reading). The earlier note follows for the record. **Conflict for Kai/Vera:** a comment in Ellis's migration above `adjust_folio` says "Never an AI tool: adjustments need a human decision". The `financial-data-integrity` skill says agents "may draft but never finalize financial adjustments without approval". Kai's brief lists `adjust_folio`. It is kept here as a proposal only: it runs as the approving owner, manager or accountant, and the SQL checks that role. If Vera prefers Ellis's stricter reading, remove it from `billing.tools` (one line), and the validator will keep the rest consistent.
- **Resolved:** the proposal and approval tables now exist (`hotel_agent_proposals`, migration `20261217000001`).
- Agents cannot use `check_in` overrides or `check_out` with an open balance, because `rpc_args` pins them to `false`. Those flows stay in the human UI.
- Atlas (agent-builder) added three tools to the brief's list: `get_reservation`, `list_housekeeping_tasks` (needs a Phase 4 table) and `list_audit_events`.
- Enums mirror the SQL checks: `source`, payment `method` (`card_external`), charge `category` (without `tax`, which only the server posts), task status and type, and room status (without `occupied` for writes).
- Strict-mode support for optional properties was not explicitly confirmed on the structured-outputs page (only part of the page was read).
- Name collision resolved: the Management Agent persona was renamed from "Atlas" to "Morgan" so it no longer shares a name with Team A's Atlas (agent-builder).
- Vera must review the tool grants, roles, approver roles and approval expiry, and Quinn must review the validator and cases, before the runtime enables any AI call.
