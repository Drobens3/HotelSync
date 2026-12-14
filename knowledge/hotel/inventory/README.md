# Knowledge folder: Ivo, Inventory Agent

Agent id: `inventory` · Model: `haiku` (`claude-haiku-5-5`) · Status: **limited** · System prompt: [`hotel-agents/prompts/inventory.md`](../../../hotel-agents/prompts/inventory.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Estimate amenity and linen needs from occupancy.  
**Allowed roles:** owner, manager  
**Tools:** `get_dashboard`  
**Approval required:** none (read-only)  
**Status note:** Limited (Phase 5): estimates consumption from occupancy only. No inventory or purchasing tables exist; cannot order anything.

## docs/

- [Linen par levels](docs/par-levels.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
