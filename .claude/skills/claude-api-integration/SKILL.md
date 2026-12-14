---
name: claude-api-integration
description: "Call the Anthropic Claude Messages API from HotelSync Netlify Functions with agent-specific prompts and models, strict tool schemas, streaming, usage tracking, budgets and error handling."
---

# Skill: Claude Api Integration

**Skill name:** `claude-api-integration`
**Used by:** Vera (`security-engineer`), Nova (`agent-console-engineer`)

## Purpose

Run both agent systems reliably and safely through the Claude API.

## When to use it

- Implementing dev-agent chat, code proposals or hotel agent runtime.
- Changing models, prompts or tool schemas.

## Required practices

1. `POST https://api.anthropic.com/v1/messages` with headers `x-api-key`, `anthropic-version`, `content-type` (see `docs/research/claude-api.md`).
2. Model from config: `opus`→`claude-opus-5-5`, `sonnet`→`claude-sonnet-5-5`, `haiku`→`claude-haiku-5-5`.
3. Tools: `{name, description, input_schema, strict: true}`; use `tool_choice: {type:'auto'}` (forced choice is rejected on current models).
4. Validate every `tool_use.input` server-side again before executing; return `tool_result` with `is_error` on failure.
5. Record `usage` (input/output/cache tokens) per call in `ai_usage_records`; enforce per-user/day budgets before calling.
6. Retry 429/529/5xx with backoff honoring `retry-after`; never retry spend-cap errors.

## Implementation guidelines

- Static system prefix (agent prompt + skills + knowledge) first, so prompt caching can apply.
- Use streaming for chat; background functions for long proposal generation.
- If no API key is configured, return a clear 'AI provider not configured' state; label any simulated output as simulated.

## Security considerations

- Key only in Functions.
- Untrusted content wrapped and labelled in prompts.
- Model output never decides authorization.

## Validation checklist

- [ ] Key not in bundle (grep build output).
- [ ] Usage recorded.
- [ ] Budget enforced.
- [ ] Tool inputs re-validated.

## Relevant examples

- `knowledge/agent-console-engineer/examples/02-structured-proposal-schema/` (executed locally, no live API call).
- `knowledge/agent-console-engineer/examples/03-claude-request-builder/` (executed, request built but not sent).
