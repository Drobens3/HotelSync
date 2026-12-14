# Night audit exception checklist

**Prepared for:** Nyx (Night Audit Agent, `night-audit`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- Well-known hotel-operations practice (industry-standard definitions; no external page fetched in this session, so treat as background, not a citation)
- [`.claude/skills/hotel-business-workflows/SKILL.md`](../../../../.claude/skills/hotel-business-workflows/SKILL.md) (project skill, 2026-12-14)

## Relevant facts

- Typical exceptions: arrivals not checked in (possible no-shows), departures not checked out, folios with open balances, rooms whose status contradicts occupancy.
- No-shows move pending/confirmed -> no_show only; the agent proposes one per reservation.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
