# Check-in and check-out workflow

**Prepared for:** Aria (Front Desk Agent, `front-desk`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`.claude/skills/hotel-business-workflows/SKILL.md`](../../../../.claude/skills/hotel-business-workflows/SKILL.md) (project skill, 2026-12-14)
- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)

## Relevant facts

- Check-in requires a confirmed reservation, arrival date = business date (or approved early arrival) and an assigned room that is vacant, clean/inspected and operational.
- Check-out posts remaining charges, settles or flags the balance, sets the room vacant + dirty and creates a housekeeping task automatically.
- The database enforces the status transitions pending->confirmed/cancelled/no_show, confirmed->checked_in/cancelled/no_show, checked_in->checked_out, and the `reservations_no_room_overlap` exclusion constraint prevents double booking.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
