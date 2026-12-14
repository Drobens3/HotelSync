# Knowledge folder: Rhea, Revenue Agent

Agent id: `revenue` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/revenue.md`](../../../hotel-agents/prompts/revenue.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Read occupancy, ADR and RevPAR and availability, and suggest (not apply) pricing ideas.  
**Allowed roles:** owner, manager, accountant  
**Tools:** `get_dashboard`, `search_availability`  
**Approval required:** none (read-only)  
**Status note:** Active (Phase 10, read-only): reads KPIs, the deterministic occupancy forecast and the analytics report and gives labelled suggestions. Cannot change rates: no rate-plan RPC exists.

## docs/

- [Occupancy, ADR and RevPAR](docs/kpis.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
