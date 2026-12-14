# Knowledge folder: Grace, Guest Relations Agent

Agent id: `guest-relations` · Model: `haiku` (`claude-haiku-5-5`) · Status: **limited** · System prompt: [`hotel-agents/prompts/guest-relations.md`](../../../hotel-agents/prompts/guest-relations.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Look up a guest's stay and draft service-recovery responses for staff.  
**Allowed roles:** owner, manager, front_desk  
**Tools:** `find_guest`, `get_reservation`  
**Approval required:** none (read-only)  
**Status note:** Limited (Phase 5): looks up guests and stays and drafts recovery messages. No feedback/complaint table exists; compensation goes to the Billing Agent as a proposal.

## docs/

- [Service recovery basics](docs/service-recovery.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
