# Knowledge folder: Bastian, Billing Agent

Agent id: `billing` · Model: `sonnet` (`claude-sonnet-5-5`) · Status: **active** · System prompt: [`hotel-agents/prompts/billing.md`](../../../hotel-agents/prompts/billing.md) · Registry: [`hotel-agents/registry.json`](../../../hotel-agents/registry.json)

Team B (hotel operations) agent. It never receives GitHub, deploy or code tools, and only sees the signed-in user's organization through tenant-scoped, audited tools.

**Purpose:** Read folios and propose charges and payments using integer minor units and the server's authoritative balance.  
**Allowed roles:** owner, manager, front_desk, accountant  
**Tools:** `get_reservation`, `find_guest`, `get_folio`, `post_charge`, `record_payment`  
**Approval required:** post_charge, record_payment  
**Status note:** Proposes post_charge and record_payment; a staff member approves each one. Refunds and adjustments are human-only (adjust_folio and record_refund are never agent tools).

## docs/

- [Folio and money rules](docs/folio-money-rules.md)

## examples/

- [`01-tool-cases.json`](examples/01-tool-cases.json): 4 static case(s). Run `python3 scripts/validate_hotel_agents.py` to validate them against the tool schemas.

## Maintenance

- Owned by Atlas (agent-builder). Tool or role changes need Vera's review (ADR-003, ADR-014).
