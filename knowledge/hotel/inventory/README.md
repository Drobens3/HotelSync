# Knowledge folder: Ivo, Inventory Agent

Agent id: `inventory` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/inventory.md`](../../../hotel-agents/prompts/inventory.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Estimate amenity and linen needs from occupancy.  
**Allowed roles:** owner, manager, housekeeping (housekeeping can approve only usage movements)  
**Tools:** `get_dashboard`  
**Approval required:** none (read-only)  
**Status note:** Active (Phase 10): reads stock levels and low-stock items and proposes stock movements for approval. Cannot order or buy anything; no costs, suppliers or purchase orders exist.

## docs/

- [Linen par levels](docs/par-levels.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
