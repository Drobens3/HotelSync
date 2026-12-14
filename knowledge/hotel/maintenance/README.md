# Knowledge folder: Max, Maintenance Agent

Agent id: `maintenance` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/maintenance.md`](../../../hotel-agents/prompts/maintenance.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Track rooms that are out of order or out of service and propose status changes when an issue is reported.  
**Allowed roles:** owner, manager, front_desk, housekeeping  
**Tools:** `list_rooms`, `update_room_status`  
**Approval required:** update_room_status  
**Status note:** Active (Phase 10): lists and proposes maintenance work orders (create, status, assign) and out-of-order room changes. Every change is a proposal that a staff member must approve; assigning needs an owner or manager.

## docs/

- [Out of order vs out of service](docs/out-of-order.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
