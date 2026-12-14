# Knowledge folder: Remy, Reservation Agent

Agent id: `reservation` · Model: `sonnet` (`claude-sonnet-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/reservation.md`](../../../hotel-agents/prompts/reservation.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Search availability and propose new, cancelled or no-show reservations with server-side availability checks and pricing.  
**Allowed roles:** owner, manager, front_desk  
**Tools:** `search_availability`, `get_reservation`, `find_guest`, `create_reservation`, `cancel_reservation`, `mark_no_show`  
**Approval required:** create_reservation, cancel_reservation, mark_no_show  
**Status note:** Proposes create_reservation, cancel_reservation and mark_no_show; a staff member approves each one.

## docs/

- [Reservation lifecycle and availability](docs/reservation-lifecycle.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 3 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
