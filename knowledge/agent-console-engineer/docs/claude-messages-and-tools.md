# Claude Messages API, tools and streaming

**Official source(s):**
- https://platform.claude.com/docs/en/api/messages
- https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
- https://platform.claude.com/docs/en/build-with-claude/streaming

**Date retrieved:** 2026-12-14  
**Prepared for:** Nova (`agent-console-engineer`)

## Relevant technical information

- `POST /v1/messages` with `x-api-key`, `anthropic-version`, `content-type`; body `model`, `max_tokens`, `system`, `messages`, `tools`, `tool_choice`, `stream`.
- Model IDs: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` (aliases opus/sonnet/haiku in Claude Code).
- Tools `{name, description, input_schema, strict}`; flow `tool_use` → app executes → `tool_result`. `tool_choice` any/tool rejected (400) on current models — use auto.
- SSE events: message_start, content_block_start/delta/stop, message_delta (cumulative usage), message_stop, ping, error.

## Implementation guidance for HotelSync

- Proposal generation uses the strict `propose_code_change` tool; the server computes diffs.
- Record usage per call.

## Known limitations

- Long proposals may exceed 60 s → background function (see software-architect budget example).
