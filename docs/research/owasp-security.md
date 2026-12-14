# OWASP Application & AI Security — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (curl of official OWASP sources) for Vera (security-engineer)

## Official sources

Read in full with `curl` and converted to text (all returned HTTP 200 and real content):

- https://owasp.org/projects/top-ten (OWASP Top 10 project page; `https://owasp.org/Top10/` redirects to `top10.owasp.org`, which this container could not reach; see Research blockers)
- https://owasp.org/projects/api-security-project (API Security project page, carries the API Security Top 10 2023 summaries; `https://owasp.org/API-Security/...` redirects to `api-security.owasp.org`, also unreachable)
- https://genai.owasp.org/llm-top-10/ (OWASP Top 10 for LLM and GenAI Apps, 2025 list)
- https://genai.owasp.org/llmrisk/llm01-prompt-injection/
- https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/
- https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
- https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/
- https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html (not in the original brief; linked from the Prompt Injection cheat sheet and directly relevant to the GitHub commit workflow)

## Relevant findings

### OWASP Top 10 (web) — current edition and A01 Broken Access Control

- The project page states: "The most current released version is the OWASP Top 10 2025." Previous versions are 2021 and 2017 (https://owasp.org/projects/top-ten).
- The A01 detail page could not be read (blocked host). The Authorization Cheat Sheet cross-references "OWASP Top 10:2025 A01 Broken Access Control", which confirms that Broken Access Control is still A01 in the 2025 edition (https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- The A01 page's own mitigation list was not read. The access-control mitigations below come from the Authorization Cheat Sheet.

### API1:2023 Broken Object Level Authorization (BOLA)

- What it is: "APIs tend to expose endpoints that handle object identifiers, creating a wide attack surface of Object Level Access Control issues." (https://owasp.org/projects/api-security-project)
- OWASP's core recommendation, from the same summary: "Object level authorization checks should be considered in every function that accesses a data source using an ID from the user."
- Supporting guidance from the Authorization Cheat Sheet, section "Ensure Lookup IDs are Not Accessible Even When Guessed or Cannot Be Tampered With":
  - "Perform access control checks on every request for the specific object or functionality being accessed. Just because a user has access to an object of a particular type does not mean they should have access to every object of that particular type."
  - Masking or randomizing IDs "is generally not sufficient by itself".
  - "Avoid exposing identifiers to the user when possible", and derive scope from the authenticated identity (JWT or server-side session).
- Input Validation Cheat Sheet: "Check authorization separately: a valid account identifier does not mean the caller may access that account." (https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html)

### API5:2023 Broken Function Level Authorization (BFLA)

- What it is: "Complex access control policies with different hierarchies, groups, and roles, and an unclear separation between administrative and regular functions, tend to lead to authorization flaws. By exploiting these issues, attackers can gain access to other users' resources and/or administrative functions." (https://owasp.org/projects/api-security-project)
- Mitigations from the Authorization Cheat Sheet:
  - **Deny by default:** "an application should be configured to deny access by default". The cheat sheet adds that "explicit configuration should be preferred over relying on framework or library defaults".
  - **Validate on every request:** "Permission should be validated correctly on every request". The check should use "global, application-wide configuration rather than needing to be applied individually to every method or class", because "Even if just a single access control check is 'missed', the confidentiality and/or integrity of a resource can be jeopardized."
  - **Server-side location:** "Developers must never rely on client-side access control checks"; checks "must be performed server-side, at the gateway, or using serverless functions".
  - **Least privilege:** apply it "both horizontally and vertically", and review periodically for "privilege creep".
  - **Prefer ABAC/ReBAC over RBAC:** among the reasons given is "Supports Multi-Tenancy and Cross-Organizational Requests". The sheet says RBAC "is poorly suited" when "distinct organizations or customers will need access to the same set of protected resources".
  - **Exit safely:** centralize failure handling, and do not expose "system logs or debugging output" in error messages (CWE-209).
  - **Logging and tests:** log access-control events, and "Create Unit and Integration Test Cases for Authorization Logic". Tests should check, for example, whether access is "being denied by default".

### API4:2023 Unrestricted Resource Consumption

- What it is: "Satisfying API requests requires resources such as network bandwidth, CPU, memory, and storage. Other resources such as emails/SMS/phone calls or biometrics validation are made available by service providers via API integrations, and paid for per request. Successful attacks can lead to Denial of Service or an increase of operational costs." (https://owasp.org/projects/api-security-project)
- The API4 detail page (with its mitigation list) could not be read. Related guidance that was read:
  - Input Validation Cheat Sheet: "Apply request size limits before buffering or parsing input, and configure parser limits such as maximum nesting depth". Also: "A schema check after parsing cannot protect a parser that has already exhausted resources." Arrays need "Minimum and maximum item counts".
  - LLM10 (below) covers the LLM-specific cost dimension.
- Also relevant from the project page: API6:2023 Unrestricted Access to Sensitive Business Flows, which exposes flows "such as buying a ticket … without compensating for how the functionality could harm the business if used excessively in an automated manner". Inference: HotelSync's booking and availability endpoints fall in this category.

### LLM01:2025 Prompt Injection

- What it is: "A Prompt Injection Vulnerability occurs when user prompts alter the LLM's behavior or output in unintended ways." Injected instructions "do not need to be human-visible/readable, as long as the content is parsed by the model." (https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- Indirect injection "occur[s] when an LLM accepts input from external sources, such as websites or files".
- Listed impacts include "Providing unauthorized access to functions available to the LLM" and "Executing arbitrary commands in connected systems".
- OWASP is explicit that no complete fix exists: "it is unclear if there are fool-proof methods of prevention for prompt injection."
- Mitigations (LLM01 page):
  1. Constrain model behavior in the system prompt.
  2. Define output formats and "use deterministic code to validate adherence to these formats".
  3. Filter inputs and outputs.
  4. Least privilege: "handle these functions in code rather than providing them to the model".
  5. "Require human approval for high-risk actions".
  6. "Segregate and identify external content".
  7. Adversarial testing, "treating the model as an untrusted user".
- LLM Prompt Injection Prevention Cheat Sheet (https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html):
  - Input screening "is not a security boundary". Instead: "Enforce permissions and parameter validation at the tool boundary, apply least privilege, screen remote content as untrusted input, and treat model output as untrusted".
  - Structured prompts and delimiters: "do not treat text labels or prompt wording as an enforcement boundary".
  - Indirect vectors it lists include "Code comments and documentation that AI coding assistants analyze", "Commit messages and merge request descriptions", "Issue descriptions and user reviews", and "Email content and attachments". All of these appear in HotelSync, both in guest content and in the dev-agent workflow.
  - HITL: "The execution component must verify approval for the exact action." Also: "Reserve approval prompts for consequential actions" to avoid approval fatigue.
  - Conversation integrity: "Conversation history received from the client is untrusted input, not trusted state". The server should "keep the authoritative transcript on the server", and "An approval recorded in the transcript does not authorize the next call".
  - Agent-specific: "Validate tool calls against user permissions and session context" and "Implement tool-specific parameter validation".
  - Least privilege: "Use read-only database accounts where possible".
  - Monitoring: "Implement request rate limiting per user/IP". Logs should exclude "credentials, secrets, and unnecessary sensitive prompt or response content".
  - Hidden text: check untrusted documents for text that does not render, and send them to human review if flagged.
  - Deployment checklist includes "Implement emergency controls and kill switches" and "Deploy HTML/Markdown sanitization for output rendering".

### LLM02:2025 Sensitive Information Disclosure

- Covers both the LLM and its application context. The example scenarios include "A user receives a response containing another user's personal data due to inadequate data sanitization" (https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/).
- Mitigations relevant to HotelSync:
  - "Enforce Strict Access Controls": "Only grant access to data that is necessary for the specific user or process."
  - "Restrict Data Sources": "ensure runtime data orchestration is securely managed to avoid unintended data leakage".
  - "Robust Input Validation".
  - "Conceal System Preamble".
  - Follow API8:2023 to avoid "leaking sensitive information through error messages or configuration details".
  - "Tokenization and Redaction": "pattern matching can detect and redact confidential content before processing".
  - Transparency about "data retention, usage, and deletion".
- Federated learning, differential privacy and homomorphic encryption are listed too. Inference: these apply to model training, which HotelSync does not do, so they are out of scope.

### LLM06:2025 Excessive Agency

- What it is: "the vulnerability that enables damaging actions to be performed in response to unexpected, ambiguous or manipulated outputs from an LLM". Root causes are "excessive functionality; excessive permissions; or excessive autonomy" (https://genai.owasp.org/llmrisk/llm062025-excessive-agency/).
- Triggers include indirect injection and, "in multi-agent/collaborative systems", "a malicious/compromised peer agent".
- Mitigations (LLM06 page):
  1. "Minimize extensions".
  2. "Minimize extension functionality".
  3. "Avoid open-ended extensions" such as "run a shell command, fetch a URL".
  4. "Minimize extension permissions". This should be enforced "by applying appropriate database permissions for the identity that the LLM extension uses".
  5. "Execute extensions in user's context", "with the minimum privileges necessary".
  6. "Require user approval": "human-in-the-loop control to require a human to approve high-impact actions before they are taken".
  7. "Complete mediation": "Implement authorization in downstream systems rather than relying on an LLM to decide if an action is allowed or not."
  8. Sanitise inputs and outputs, and use ASVS, SAST, DAST and IAST.
- AI Agent Security Cheat Sheet (https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html):
  - "Grant or widen tool permissions, allowlists, and auto-approval only through user- or administrator-controlled configuration that the agent cannot write".
  - Treat agent configuration committed to a repository as untrusted: "it may narrow tool permissions, but must not widen them".
  - Tool Authorization Middleware: "A user_confirmed flag is insufficient". The component "must verify that the approval belongs to the current actor and exact tool call, remains valid, and has not already been consumed". It should "Check and consume the approval in one atomic step", and "Changes to the target or parameters require new approval."
  - High-Impact Action Integrity Controls:
    - "Separate decision-making from execution."
    - "Bind approval to the exact action. Include the actor, tool name, target resource, normalized parameters, timestamp, and expiry in the approval record."
    - "Use short-lived authorization artifacts and replay protection".
    - "Require step-up authentication for critical actions such as … privilege changes, bulk deletion, or production deployment".
    - "Fail closed when risk classification, approval validation, policy lookup, or audit logging fails."
  - Coding agents: "Check the pending action itself, not the agent's description of it". Treat "a secret reaching a network call (curl, a push to an unknown remote …)" as dangerous. "Fail closed" if a hook crashes or times out.
  - Git in agent-writable workspaces: "Do not auto-approve any Git command". Require approval before writes to `.git/`, `hooks/` or `config`. Repository config such as `core.fsmonitor` or filter drivers can execute programs.
  - Multi-agent: "Implement trust boundaries between agents", "Prevent privilege escalation through agent chains", "Apply circuit breakers".
  - Monitoring: "Track token usage and costs per session/user". Log "approval identifier, execution result, and policy version".

### LLM10:2025 Unbounded Consumption

- What it is: an application "allows users to conduct excessive and uncontrolled inferences, leading to risks such as denial of service (DoS), economic losses, model theft, and service degradation". It explicitly names "Denial of Wallet (DoW)" (https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/).
- Mitigations:
  - "Input Validation", so that inputs "do not exceed reasonable size limits".
  - "Rate Limiting": "rate limiting and user quotas".
  - "Resource Allocation Management".
  - "Timeouts and Throttling".
  - "Sandbox Techniques": "Restrict the LLM's access to network resources, internal services, and APIs".
  - "Comprehensive Logging, Monitoring and Anomaly Detection".
  - "Graceful Degradation".
  - "Limit Queued Actions and Scale Robustly": "restrictions on the number of queued actions and total actions".
  - Also listed: limiting exposure of logits/logprobs, and watermarking. Inference: logprobs exposure is only relevant if HotelSync passes such fields through, which it should not.

### Authentication Cheat Sheet

Source: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html

- "Require Re-authentication for Sensitive Features", for example before changing a password or email "or before sensitive transactions".
- Re-authenticate after risk events and for "Critical Actions".
- Accepted mechanisms include MFA and "Bound Authenticators". Do not use security questions.
- Use generic error messages for login, recovery and registration: the response must not reveal whether "The account does not exist" or "is locked or disabled".
- Automated attacks (brute force, credential stuffing, password spraying):
  - MFA "is by far the best defense".
  - Login throttling and account lockout.
- "Ensure that all failures are logged and reviewed".

### Session Management Cheat Sheet

Source: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html

- Tokens: use a CSPRNG with "at least 128 bits of entropy; prefer 160 bits or more".
- If disclosure of the session store is in scope, "store a one-way verifier instead" of the raw token.
- Cookies:
  - The `Secure` attribute is "mandatory".
  - `HttpOnly` is "mandatory to prevent the session ID stealing through XSS".
  - Session cookies "must explicitly set SameSite=Strict (preferred) or SameSite=Lax". SameSite is "defense in depth against CSRF, not as a replacement for a CSRF token".
- "The session ID must be renewed or regenerated … after any privilege level change". Inference: this includes a super-admin entering a tenant or impersonation context.
- Use idle and absolute timeouts. "Session timeout management and expiration must be enforced server-side."

### Secrets Management Cheat Sheet

Source: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html

- The problem it addresses: secrets "hardcoded within the source code in plaintext, littered throughout configuration files".
- Recommendations:
  - Centralize storage.
  - Enforce least privilege "scoped strictly to the specific secrets and operations required for each workload".
  - Automate rotation, and use dynamic or short-lived secrets where possible.
  - Audit secret access.
- CI/CD:
  - "keep application runtime secrets out of the pipeline and let the deployed service fetch its own".
  - Authenticate pipelines "with short-lived OIDC tokens".
  - Scope credentials "to the job and stage that needs them".
- Detection: enable secrets detection "via pre-commit hook" before commit or PR, and consider "more than one detection utility".
- Incident response: revoke, rotate and delete. Secrets in git history need deliberate handling, because rewriting history "will break any other links to a given commit".
- Separate production and development secrets.

### Input Validation Cheat Sheet

Source: https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html

- Validate both "syntax … and semantics". The sheet's own example is about bookings: "a booking needs valid dates and an end date after its start date."
- Use an allowlist over a denylist.
- Use schema validation with explicit required and additional properties. "Bind only intended input fields" (mass assignment, API3:2023).
- "Trusting internal sources" is a pitfall: validate data "when it crosses a trust boundary". Inference: this includes LLM tool-call arguments and OTA or channel-manager feeds.
- Do not log rejected input verbatim.

## Technical limitations

- **No complete prompt-injection defense exists**, per OWASP itself ("unclear if there are fool-proof methods"). Filters, delimiters and guardrail models reduce risk but are "not a security boundary". Security must come from deterministic controls outside the model: authorization, tool allow-lists and approvals.
- **Hidden or invisible content.** Prompts "do not need to be human-visible". Unicode tag characters, hidden document text and markup can reach the model even when a human reviewer sees nothing unusual.
- **Approval fatigue.** OWASP cites approval of 93% of permission prompts in one coding agent. Asking for approval on everything weakens the approval.
- **Pre-execution hooks are partial.** "a hook only sees what the agent sends through it", and "exfiltration split across several separate calls is hard to catch at a single action".
- **Git itself can execute code.** Running `git status`/`git diff` in an agent-writable checkout can run repository-chosen programs. Approving a diff does not make the workspace safe.
- **RLS has edge cases.** Inference: PostgreSQL RLS does not apply to table owners or `BYPASSRLS` roles unless `FORCE ROW LEVEL SECURITY` is set. Pooled connections can leak tenant context if a setting is session-scoped rather than transaction-scoped. HotelSync's `backend/app/core/database.py` states the API "connects as a non-owner role" and uses `set_config(..., true)` (transaction-local), which addresses both. The OWASP pages read here do not cover RLS specifics.
- **Serverless rate limiting.** Inference: Netlify Functions are stateless, so per-tenant quotas and spend counters need a shared store (the database or a KV store). In-memory counters do not work across instances.

## Architecture implications for HotelSync

1. **Tenant isolation at DB + API (A01, API1, API5, LLM02).**
   - Keep both layers, as the Authorization Cheat Sheet advises ("Do not depend on any single framework, library, technology, or control to be the sole thing enforcing proper access control"):
     - an explicit `organization_id` filter in repositories;
     - PostgreSQL RLS keyed to `app.current_org_id`, failing closed when the setting is unset (already in `backend/migrations/versions/0001_initial_schema.py` and `backend/app/core/database.py`).
   - Derive the tenant from the authenticated session or token, never from a client-supplied header or body field.
   - Check every object ID in a route against the caller's org and property scope, not just its role.
   - Inference: ABAC-style checks (org, property, role, action) fit multi-tenancy better than role names alone, as the cheat sheet notes.
2. **Super-admin console as a separate privilege tier (API5).**
   - Platform-admin functions need separate routes and explicit deny-by-default guards.
   - Use step-up re-authentication or MFA for critical actions, and regenerate the session on privilege change.
   - Inference: cross-tenant support access should be time-boxed, audited, and visible to the tenant.
3. **Agent tools follow least privilege (LLM06, LLM01 #4).**
   - Each PMS agent gets a fixed, narrow tool set: no generic SQL, shell or fetch-URL tools.
   - Tools run in the requesting user's tenant context, through the same service layer and RLS, using a DB role without DDL or cross-tenant rights.
   - Read-only tools should use read-only access where practical.
   - Tool arguments are validated with strict schemas in code: "Complete mediation".
   - Tool permissions and auto-approval lists live in admin-controlled config that agents cannot write.
4. **Human approval for high-impact actions (LLM01 #5, LLM06 #6, AI Agent Security §4).**
   - Classify actions by risk (read / reversible write / financial or guest-facing / destructive / administrative).
   - Agents only propose high-impact actions. A separate execution component re-checks authorization and a stored approval bound to the exact action, then consumes that approval atomically.
   - Inference: examples of high-impact actions are refunds, rate changes, cancellations, bulk messaging to guests, and deletions.
5. **Guest content is untrusted (LLM01 indirect, LLM02).**
   - Guest messages, reviews, emails, booking notes, OTA payloads and uploaded documents are data, not instructions.
   - Mark such content as untrusted in prompts and never let it drive privileged tools without approval.
   - Screen it for hidden text and invisible Unicode.
   - Sanitize HTML/Markdown in rendered model output.
   - Keep the authoritative conversation transcript on the server.
   - Redact PII and payment data before it enters prompts where it is not needed.
6. **Secrets only on the server in Netlify Functions (Secrets Management, LLM02).**
   - Anthropic, GitHub, payment and email credentials stay in server-side environment variables or a secret store and never reach the browser bundle.
   - Inference: in Next.js, only `NEXT_PUBLIC_*` variables are exposed to the client, so secrets must never use that prefix.
   - Never place secrets in prompts or tool results. Scope tokens narrowly, rotate them, and scan commits for secrets before push.
7. **Spend and rate limits (LLM10, API4, API6).**
   - Rate limits per user, per tenant and per IP.
   - Max input size and max output tokens per call.
   - Caps on agent loop iterations and tool calls, with timeouts.
   - Daily or monthly token and dollar budgets per tenant and per dev agent, held in a shared store, with alerts and a kill switch.
   - Throttle booking and availability flows against automated abuse.
8. **GitHub commit workflow: allow-list and approval bound to the diff hash (AI Agent Security, LLM06).**
   - Dev agents produce a proposal: a patch plus metadata. A separate server-side committer, not the agent, applies it.
   - The approval record binds to approver, repo, base commit SHA, target branch, a SHA-256 of the normalized diff, and an expiry. It is single-use.
   - Any change to the diff or base requires new approval, per the cheat sheet's "Changes to the target or parameters require new approval."
   - Inference: enforce a path allow-list, for example deny `.github/workflows/**`, `.claude/**`, `netlify.toml`, migrations, auth and RLS code, and `.git*` unless step-up approved.
   - Push to a feature branch or open a PR, never directly to `main`. Use a GitHub App or fine-grained token scoped to one repo with contents and PR permissions only.
   - Run secret scanning on the diff before commit.

## Recommended implementation

| Threat | OWASP ref | Control |
|---|---|---|
| Cross-tenant data read/write via ID tampering | A01:2025, API1:2023 | Tenant from session only; repository `organization_id` filter + RLS (non-owner role, transaction-local `app.current_org_id`, fail closed); per-object ownership check; cross-tenant integration tests |
| Tenant user calling admin/super-admin functions | API5:2023 | Deny-by-default route guards applied globally; separate admin routers; permission checks server-side on every request; tests asserting 403 for each role/endpoint pair |
| Mass assignment / over-posting | API3:2023, Input Validation CS | Pydantic/JSON schemas with `extra="forbid"`; bind only intended fields; separate read/write schemas |
| Credential stuffing / brute force | Authentication CS | MFA (mandatory for super-admin, recommended for tenant admins); login throttling + lockout; generic error messages; log all failures |
| Session hijack / fixation / CSRF | Session Management CS | CSPRNG tokens ≥128 bits; `Secure`, `HttpOnly`, `SameSite=Strict/Lax` cookies + CSRF token; regenerate on login and privilege change; server-side idle + absolute timeouts |
| Sensitive action without fresh auth | Authentication CS, AI Agent Security CS | Step-up re-auth for refunds above threshold, role changes, bulk deletes, commit approvals |
| Direct prompt injection by staff/guest | LLM01:2025 | Treat as unsolvable at the model layer; constrain the system prompt; enforce authorization at the tool boundary; output schema validation; adversarial tests |
| Indirect injection via guest messages, reviews, emails, OTA data, documents | LLM01:2025, Prompt Injection CS | Mark untrusted content in prompts; hidden-text and invisible-Unicode screening; no privileged tool calls driven solely by untrusted content without HITL; sanitize rendered output |
| Forged conversation history | Prompt Injection CS | Server-authoritative transcript; client sends conversation ID only; re-authorize each tool call at execution time |
| Agent overreach (excess tools or permissions) | LLM06:2025 | Per-agent tool allow-list in admin-only config; narrow, typed tools (no shell/SQL/URL fetch); tenant-scoped DB role; strict argument schemas |
| High-impact agent action executed without consent | LLM06:2025, AI Agent Security CS | Risk classification; propose-then-execute; approval record bound to actor + tool + target + normalized params + expiry; atomic check-and-consume; fail closed |
| PII / secret leakage via LLM output or logs | LLM02:2025, Secrets CS | Minimize and redact data in prompts; never put secrets in prompts; output screening; logs exclude secrets and full prompts; generic error messages |
| Secret exposure in frontend or repo | Secrets Management CS | Secrets only in Netlify Function env vars or a secret store; no `NEXT_PUBLIC_` secrets; pre-commit and pre-push secret scanning; rotate on exposure |
| Denial of wallet / LLM cost blow-up | LLM10:2025, API4:2023 | Per-user/tenant/IP rate limits; input size and `max_tokens` caps; agent step and tool-call caps; timeouts; per-tenant budgets in a shared store; alerts + kill switch |
| Automated abuse of booking/availability | API6:2023 | Rate limiting and anomaly detection on public booking endpoints; inventory holds with expiry |
| Malicious or altered dev-agent commit | LLM06:2025, AI Agent Security CS | Server-side committer; approval bound to SHA-256 of diff + base SHA + branch + approver + expiry, single-use; path allow-list/deny-list; PR to feature branch only; repo-scoped GitHub App token |
| Agent-written repo config widening permissions or executing code | AI Agent Security CS | Deny agent writes to `.github/`, `.claude/`, `.git*`, hooks, CI config; run git in a sandbox with `-c core.fsmonitor=false` etc.; repo config may only narrow permissions |
| Compromised peer agent | LLM06:2025, AI Agent Security CS §7 | Trust boundaries between agents; inter-agent messages treated as untrusted data; no privilege inheritance through agent chains; circuit breakers |
| Undetected abuse | Authorization CS, AI Agent Security CS | Structured audit log of auth decisions, tool calls, approvals (approval ID, policy version, result); anomaly alerts on spend and tool frequency |

## Open questions and decisions

1. **Threshold for "high-impact".** Which PMS actions require human approval: refunds above X, rate changes, cancellations, any outbound guest message, bulk operations? The product owner and Vera need to define the risk tiers. OWASP warns against approving everything.
2. **Super-admin cross-tenant access.** Is read-only support access allowed? Does it need tenant consent, time-boxing and tenant-visible audit? This needs a decision.
3. **MFA policy.** Should MFA be mandatory for super-admins (recommended) and tenant owners? Which factors (TOTP, passkeys)?
4. **Session vs JWT.** The Session Management guidance assumes server-side sessions. If the backend uses stateless JWTs, revocation and privilege-change handling need a design.
5. **Hosting split.** The brief names Netlify Functions, but the repo backend is Python (`backend/app`, SQLAlchemy/Alembic). Which secrets live in Netlify and which live in the Python API's host? Where does the GitHub committer run?
6. **Budget numbers.** What are the per-tenant and per-dev-agent daily and monthly token and dollar caps, and what happens at the cap: hard stop or degraded mode?
7. **Diff-hash canonicalization.** What exactly gets hashed: unified diff text vs. tree SHA of the resulting commit? Inference: binding to base SHA + resulting git tree SHA is more robust than hashing diff text. Rowan or Vera should decide.
8. **Path deny-list scope.** Can dev agents ever touch migrations, RLS policies, auth code or CI? If yes, require two-person approval or step-up?
9. **Guardrail model.** Should HotelSync add a classifier (input/output screening) on top of the deterministic controls? This adds cost and latency, and OWASP presents it as optional and additive.
10. **LLM Top 10 version.** The genai.owasp.org navigation lists "LLM Top 10 for 2026", but the landing page content read here is the 2025 list. Check whether a 2026 edition has been published, and re-map the risk IDs if so.

## Research blockers

- **`top10.owasp.org` blocked.** `https://owasp.org/Top10/` and the A01 Broken Access Control page redirect to `top10.owasp.org`, which the container's proxy rejects (HTTP 403, host not allowed). As a result:
  - The A01:2025 description, CWE mapping and official mitigation list were **not read**.
  - A01's position and name are confirmed only indirectly: the project page says 2025 is current, and the Authorization Cheat Sheet references "OWASP Top 10:2025 A01 Broken Access Control".
- **`api-security.owasp.org` blocked.** `https://owasp.org/API-Security/editions/2023/en/0x11-t10/` and the API1, API4 and API5 detail pages redirect to `api-security.owasp.org`, which is also rejected. Only the one-paragraph summaries on https://owasp.org/projects/api-security-project were read. The detail pages' "How To Prevent" lists for API1, API4 and API5 were **not read**. The mitigations given above come from the Authorization and Input Validation cheat sheets and LLM10 instead.
- Fix: allow `top10.owasp.org` and `api-security.owasp.org` in the environment network policy, then re-run this research for those pages. No content from them has been inferred or paraphrased from memory.
- The cheat sheets and genai.owasp.org pages were read from text conversions of the HTML. Code samples and tables were skimmed, not reproduced.
