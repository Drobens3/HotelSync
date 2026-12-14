---
name: hotel-business-workflows
description: "Model HotelSync hotel operations correctly: reservation lifecycle, check-in/out, room moves, extensions, walk-ins, housekeeping, maintenance and folio postings."
---

# Skill: Hotel Business Workflows

**Skill name:** `hotel-business-workflows`
**Used by:** Wren (`ux-designer-apple-hig`), Quinn (`qa-engineer`), Ellis (`database-engineer`), Alex (`full-stack-engineer`)

## Purpose

Give engineers and agents a shared, validated understanding of hotel workflows.

## When to use it

- Implementing front desk, reservation, housekeeping or billing features.
- Designing hotel operations agent tools.
- Writing workflow tests.

## Required practices

1. Reservation statuses: pending → confirmed → checked_in → checked_out; pending/confirmed → cancelled or no_show. No other transitions.
2. Room state is three independent fields: occupancy (vacant/occupied), housekeeping (clean, dirty, cleaning_in_progress, inspected, do_not_disturb), maintenance (operational, maintenance_required, out_of_service).
3. Check-in requires: confirmed reservation, arrival date = business date (or approved early arrival), assigned room vacant + clean/inspected + operational.
4. Check-out: post remaining charges, settle or flag balance, set room vacant + dirty, create a housekeeping task automatically.
5. Completing cleaning sets `clean` (or `inspected` if the property requires inspection) per property policy.
6. Room move and extension re-check availability through the same exclusion constraint.

## Implementation guidelines

- One workflow implementation in Functions; UI and hotel agents call the same endpoints.
- Every workflow writes `reservation_history` and an audit log entry.
- Use the property's timezone for business dates.

## Security considerations

- Agents cannot skip workflow validation.
- Overrides (e.g. early check-in on dirty room) require a permission and are audited.

## Validation checklist

- [ ] Illegal transitions rejected server-side.
- [ ] Check-out creates housekeeping task.
- [ ] Double booking impossible.
- [ ] History + audit written.

## Relevant examples

- `knowledge/full-stack-engineer/examples/01-reservation-state-machine/` (executed).
- `knowledge/ux-designer-apple-hig/examples/01-check-in-flow/`.
