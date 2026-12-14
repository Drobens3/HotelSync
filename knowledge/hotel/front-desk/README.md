# Knowledge folder: Aria, Front Desk Agent

Agent id: `front-desk` · Model: `sonnet` (`claude-sonnet-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/front-desk.md`](../../../hotel-agents/prompts/front-desk.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Help front desk staff run arrivals, room assignment, check-in and check-out through the validated workflows.  
**Allowed roles:** owner, manager, front_desk  
**Tools:** `list_arrivals`, `list_departures`, `get_reservation`, `find_guest`, `list_rooms`, `get_folio`, `assign_room`, `check_in`, `check_out`  
**Approval required:** assign_room, check_in, check_out  
**Status note:** Proposes assign_room, check_in and check_out; a staff member approves each one.

## docs/

- [Check-in and check-out workflow](docs/check-in-out-workflow.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 3 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
