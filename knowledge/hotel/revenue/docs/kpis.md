# Occupancy, ADR and RevPAR

**Prepared for:** Rhea (Revenue Agent, `revenue`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/ARCHITECTURE.md`](../../../../docs/ARCHITECTURE.md) section 5 dashboard contract (read 2026-12-14)
- Well-known hotel-operations practice (industry-standard definitions; no external page fetched in this session, so treat as background, not a citation)

## Relevant facts

- ADR = room revenue / rooms sold; RevPAR = room revenue / rooms available = ADR x occupancy.
- HotelSync computes these in `get_dashboard` with integer division in minor units; the agent quotes them, never recomputes them.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
