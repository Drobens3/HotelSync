# Hotel workflow rules used in HotelSync

**Official source(s):**
- `docs/research/00-existing-repository-review.md` (project research derived from official sources)
- https://supabase.com/docs/guides/database/postgres/row-level-security.md

**Date retrieved:** 2026-12-14  
**Prepared for:** Alex (`full-stack-engineer`)

## Relevant technical information

- Reservation statuses: pending, confirmed, checked_in, checked_out, cancelled, no_show.
- Room tracks occupancy, housekeeping and maintenance independently.
- Check-out creates a housekeeping task and marks the room dirty.

## Implementation guidance for HotelSync

- Implement once in Functions; UI and hotel agents use the same endpoints (examples/01).

## Known limitations

- Hotel-specific policies (early check-in fees, inspection required) are configurable assumptions to confirm with the owner.
