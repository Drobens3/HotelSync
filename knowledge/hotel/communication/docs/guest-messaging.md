# Guest message drafting rules

**Prepared for:** Cora (Communication Agent, `communication`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/research/owasp-security.md`](../../../../docs/research/owasp-security.md) citing https://genai.owasp.org/llmrisk/llm01-prompt-injection/ and https://genai.owasp.org/llmrisk/llm062025-excessive-agency/ (retrieved 2026-12-14)
- Well-known hotel-operations practice (industry-standard definitions; no external page fetched in this session, so treat as background, not a citation)

## Relevant facts

- Typical transactional messages: booking confirmation, pre-arrival (1-3 days before), check-out reminder, post-stay thank-you.
- Drafts include only data the guest already knows (name, dates, confirmation code); never internal notes or payment details.
- OWASP LLM02 Sensitive Information Disclosure: avoid leaking other guests' data into generated text.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
