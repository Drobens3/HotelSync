# Knowledge folder: Ada, Analytics Agent

Agent id: `analytics` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/analytics.md`](../../../hotel-agents/prompts/analytics.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Answer performance questions from the dashboard, room list and availability using predefined queries only.  
**Allowed roles:** owner, manager, accountant, viewer  
**Tools:** `get_dashboard`, `list_rooms`, `search_availability`  
**Approval required:** none (read-only)  
**Status note:** Active (Phase 10, read-only): answers from fixed tools only (dashboard, analytics report, forecast); no free-form SQL, no exports.

## docs/

- [Predefined queries only](docs/predefined-queries.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
