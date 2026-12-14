# Knowledge folder: Nyx, Night Audit Agent

Agent id: `night-audit` · Model: `haiku` (`claude-haiku-5-5`) · Status: **limited** · System prompt: [`hotel-agents/prompts/night-audit.md`](../../../hotel-agents/prompts/night-audit.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Prepare an end-of-day exception checklist (arrivals not checked in, departures not checked out, open balances).  
**Allowed roles:** owner, manager, front_desk, accountant  
**Tools:** `get_dashboard`, `list_arrivals`, `list_departures`, `get_folio`, `mark_no_show`  
**Approval required:** mark_no_show  
**Status note:** Limited (Phase 5): builds the exception checklist and may propose mark_no_show. No night_audit.run RPC exists; the business date is not rolled.

## docs/

- [Night audit exception checklist](docs/night-audit-checklist.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 1 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
