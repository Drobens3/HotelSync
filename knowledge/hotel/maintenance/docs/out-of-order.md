# Out of order vs out of service

**Prepared for:** Max (Maintenance Agent, `maintenance`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- Well-known hotel-operations practice (industry-standard definitions; no external page fetched in this session, so treat as background, not a citation)
- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)

## Relevant facts

- Out of order (OOO): room cannot be sold, usually removed from inventory for repairs. Out of service (OOS): short-term, still counted in inventory.
- HotelSync's `rooms.status` holds both values; the demo seeds 3 rooms out of order/service.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
