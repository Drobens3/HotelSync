# Knowledge folder: Hana, Housekeeping Agent

Agent id: `housekeeping` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/housekeeping.md`](../../../hotel-agents/prompts/housekeeping.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Prioritise cleaning around arrivals and keep room status accurate, without ever seeing guest identity (ADR-014).  
**Allowed roles:** owner, manager, front_desk, housekeeping  
**Tools:** `get_dashboard`, `list_rooms`, `list_housekeeping_tasks`, `update_room_status`, `complete_housekeeping_task`  
**Approval required:** update_room_status, complete_housekeeping_task  
**Status note:** Proposes update_room_status and complete_housekeeping_task; no guest data is reachable.

## docs/

- [Room status and guest privacy](docs/room-status-and-privacy.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 3 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
