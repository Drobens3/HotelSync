# Folio and money rules

**Prepared for:** Bastian (Billing Agent, `billing`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)
- [`.claude/skills/human-approval-workflows/SKILL.md`](../../../../.claude/skills/human-approval-workflows/SKILL.md) (project skill, 2026-12-14)
- PCI DSS v4.0 requirement 3.3.1 (sensitive authentication data such as CVV must not be stored after authorization), https://www.pcisecuritystandards.org/ — well-known standard, **not fetched in this session**

## Relevant facts

- Money is `bigint` minor units plus a 3-letter currency; ledgers are append-only, so corrections are new adjustment lines, never edits.
- Refunds, adjustments and payments are high-impact actions and need approval bound to the exact payload (e.g. hash of {reservation_id, amount_minor, reason}).
- HotelSync stores no payment card data of any kind; the agent must never accept or repeat card numbers or CVV.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
