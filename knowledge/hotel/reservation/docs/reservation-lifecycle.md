# Reservation lifecycle and availability

**Prepared for:** Remy (Reservation Agent, `reservation`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`.claude/skills/hotel-business-workflows/SKILL.md`](../../../../.claude/skills/hotel-business-workflows/SKILL.md) (project skill, 2026-12-14)
- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)

## Relevant facts

- Statuses: pending, confirmed, checked_in, checked_out, cancelled, no_show. No other transitions are allowed.
- Stay dates are `date` values in the property timezone; the night of check_out is not occupied (`daterange(check_in, check_out, '[)')`).
- Phase 3 still accepted a client-supplied `total_minor`; Phase 4 RPCs compute totals server-side, so the agent never supplies a price.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
