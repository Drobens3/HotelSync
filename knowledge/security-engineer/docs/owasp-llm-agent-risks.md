# OWASP LLM Top 10 (2025) and AI agent controls

**Official source(s):**
- https://genai.owasp.org/llmrisk/llm01-prompt-injection/
- https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
- https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/
- https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html

**Date retrieved:** 2026-12-14  
**Prepared for:** Vera (`security-engineer`)

## Relevant technical information

- LLM01: no fool-proof prevention for prompt injection; mitigate with least privilege, human approval, segregation of untrusted content, output validation.
- LLM06 Excessive Agency: minimize tools/permissions; complete mediation — the system, not the model, authorizes actions.
- LLM10 Unbounded Consumption ('Denial of Wallet'): rate limits, quotas, timeouts.
- AI Agent Security cheat sheet: bind approval to the exact action; check and consume approval atomically; agents must not edit their own permission config.

## Implementation guidance for HotelSync

- Every tool call authorized server-side; approvals bound to payload hash + base SHA; per-user/day AI budgets.

## Known limitations

- Some OWASP Top 10 / API Top 10 detail pages redirect to hosts blocked during research (see docs/research/owasp-security.md).
