# Predefined queries only

**Prepared for:** Ada (Analytics Agent, `analytics`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/research/owasp-security.md`](../../../../docs/research/owasp-security.md) citing https://genai.owasp.org/llmrisk/llm01-prompt-injection/ and https://genai.owasp.org/llmrisk/llm062025-excessive-agency/ (retrieved 2026-12-14)
- [`docs/DATABASE.md`](../../../../docs/DATABASE.md) (Ellis, Phase 3, read 2026-12-14)

## Relevant facts

- Agents never run arbitrary SQL (CLAUDE.md security rules). Analytics answers only come from fixed tools that run under RLS as the user.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
