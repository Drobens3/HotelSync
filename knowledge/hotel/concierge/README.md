# Knowledge folder: Cleo, Concierge Agent

Agent id: `concierge` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/concierge.md`](../../../hotel-agents/prompts/concierge.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Help staff answer guest questions about the hotel and the weather, using only hotel-provided information and the cached forecast.  
**Allowed roles:** owner, manager, front_desk, housekeeping, accountant, viewer  
**Tools:** `get_weather`  
**Approval required:** none (read-only)  
**Status note:** Weather and hotel information from knowledge only; no curated places database exists yet, so local recommendations are declined or escalated.

## docs/

- [Weather data and attribution](docs/weather-attribution.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 2 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
