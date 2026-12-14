# Which agent handles what

**Prepared for:** Morgan (Management Agent, `management`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`.claude/skills/hotel-business-workflows/SKILL.md`](../../../../.claude/skills/hotel-business-workflows/SKILL.md) (project skill, 2026-12-14)
- [`docs/research/owasp-security.md`](../../../../docs/research/owasp-security.md) citing https://genai.owasp.org/llmrisk/llm01-prompt-injection/ and https://genai.owasp.org/llmrisk/llm062025-excessive-agency/ (retrieved 2026-12-14)

## Relevant facts

- Front desk: room assignment, check-in/out. Reservation: availability, bookings, cancellations, no-shows. Billing: folios, charges, payments, adjustments. Housekeeping: room status and tasks.
- OWASP LLM06 Excessive Agency: give each agent only the functionality it needs. That is why Management has no write tools.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
