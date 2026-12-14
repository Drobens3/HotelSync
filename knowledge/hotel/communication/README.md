# Knowledge folder: Cora, Communication Agent

Agent id: `communication` · Model: `haiku` (`claude-haiku-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/communication.md`](../../../hotel-agents/prompts/communication.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Draft guest-facing messages (confirmations, pre-arrival, check-out reminders) for staff to review and send themselves.  
**Allowed roles:** owner, manager, front_desk  
**Tools:** `get_reservation`, `find_guest`, `list_arrivals`  
**Approval required:** none (read-only)  
**Status note:** Drafts only. No message-sending tool exists; staff copy and send drafts through their own channels.

## docs/

- [Guest message drafting rules](docs/guest-messaging.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 2 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
