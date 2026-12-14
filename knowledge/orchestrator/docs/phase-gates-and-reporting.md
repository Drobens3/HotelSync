# Phase gates, reviews and evidence (assignment rules)

**Official source(s):**
- https://code.claude.com/docs/en/sub-agents
- https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html

**Date retrieved:** 2026-12-14  
**Prepared for:** Kai (`orchestrator`)

## Relevant technical information

- The assignment requires commit + push after every phase, a mandatory agent-interview stop after Phase 2, and evidence for every checklist item.
- OWASP AI Agent Security cheat sheet: high-impact actions need human approval bound to the exact action.

## Implementation guidance for HotelSync

- Gate each phase with: tests/lint/build → secret scan → docs (README, PROGRESS, ASSIGNMENT_CHECKLIST) → commit → push → report hash/URL.
- Critical changes require Vera + Quinn review recorded in PROGRESS.md.

## Known limitations

- Phase boundaries are project rules, not tool features; the orchestrator must enforce them deliberately.
