# Room status and guest privacy

**Prepared for:** Hana (Housekeeping Agent, `housekeeping`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`.claude/skills/hotel-business-workflows/SKILL.md`](../../../../.claude/skills/hotel-business-workflows/SKILL.md) (project skill, 2026-12-14)
- [ADR-014 in `docs/DECISIONS.md`](../../../../docs/DECISIONS.md) (owner decision, 2026-12-14)
- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)

## Relevant facts

- Housekeeping and viewer roles see room and stay data without guest identity (ADR-014); the Housekeeping agent therefore has no tool that returns guest names.
- `rooms.status` values: available, occupied, dirty, clean, inspected, out_of_order, out_of_service (single column, not the skill's three-field model). `update_room_status` never sets occupied, and the housekeeping role may only do dirty->clean and clean->inspected (enforced in SQL).
- Prioritise rooms needed for today's arrivals first, then stay-overs, then vacant dirty rooms.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
