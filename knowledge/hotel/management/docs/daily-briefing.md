# Daily management briefing

**Prepared for:** Morgan (Management Agent, `management`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/ARCHITECTURE.md`](../../../../docs/ARCHITECTURE.md) section 5 dashboard contract (read 2026-12-14)
- Well-known hotel-operations practice (industry-standard definitions; no external page fetched in this session, so treat as background, not a citation)

## Relevant facts

- `get_dashboard` returns occupancy (occupied/sellable, percent 0-100 with one decimal), arrivals expected/checked_in, departures expected/checked_out, in-house, room revenue, ADR and RevPAR for a business date in the property timezone.
- A good morning briefing order: (1) arrivals still to check in and rooms not ready, (2) departures and late check-outs, (3) rooms out of order, (4) open housekeeping tasks, (5) weather that affects operations.
- Inference: the management agent should route, not act; every write belongs to a specialist agent with its own approval.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
