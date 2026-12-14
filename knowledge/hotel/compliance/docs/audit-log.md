# Reading the audit log

**Prepared for:** Cyrus (Compliance Agent, `compliance`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)
- [`docs/research/owasp-security.md`](../../../../docs/research/owasp-security.md) citing https://genai.owasp.org/llmrisk/llm01-prompt-injection/ and https://genai.owasp.org/llmrisk/llm062025-excessive-agency/ (retrieved 2026-12-14)

## Relevant facts

- `audit_logs` is append-only (update/delete/truncate raise), scoped by `organization_id`, and `actor_id` survives user deletion.
- Member events: member.added / member.role_changed / member.removed. Findings are observations, not legal opinions.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
