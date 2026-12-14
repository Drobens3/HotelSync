# Knowledge folder: Morgan, Management Agent

Agent id: `management` · Model: `sonnet` (`claude-sonnet-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/management.md`](../../../hotel-agents/prompts/management.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Give owners and managers a cross-department picture of the property and route work to the right specialist agent or person.  
**Allowed roles:** owner, manager  
**Tools:** `get_dashboard`, `list_arrivals`, `list_departures`, `list_rooms`, `search_availability`, `list_housekeeping_tasks`, `get_weather`  
**Approval required:** none (read-only)  
**Status note:** Read-only. Summarises and routes; specialist agents propose write actions.

## docs/

- [Daily management briefing](docs/daily-briefing.md)
- [Which agent handles what](docs/routing.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 2 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
