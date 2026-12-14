# Knowledge folder: Cyrus, Compliance Agent

Agent id: `compliance` · Model: `haiku` (`claude-haiku-5-5`) · Status: **limited** · System prompt: [`hotel-agents/prompts/compliance.md`](../../../hotel-agents/prompts/compliance.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Review the organization's audit log for unusual activity and summarise observations.  
**Allowed roles:** owner, manager  
**Tools:** `list_audit_events`  
**Approval required:** none (read-only)  
**Status note:** Limited (Phase 5): reads audit events and summarises observations. Advisory only.

## docs/

- [Reading the audit log](docs/audit-log.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
