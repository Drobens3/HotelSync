# Knowledge folder: Sam, Staff Management Agent

Agent id: `staff-management` · Model: `haiku` (`claude-haiku-5-5`) · Status: **limited** · System prompt: [`hotel-agents/prompts/staff-management.md`](../../../hotel-agents/prompts/staff-management.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Suggest how to balance housekeeping workload for the day.  
**Allowed roles:** owner, manager  
**Tools:** `get_dashboard`, `list_housekeeping_tasks`  
**Approval required:** none (read-only)  
**Status note:** Limited (Phase 5): suggests workload splits from task counts. No staff/schedule tables exist; cannot assign people.

## docs/

- [Housekeeping workload estimation](docs/workload.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
