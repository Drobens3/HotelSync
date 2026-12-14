# Anthropic Claude API — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (WebFetch of official docs) for Nova (agent-console-engineer) and Rowan (software-architect)

## Official sources

- https://platform.claude.com/docs/en/about-claude/models/overview (models table; redirected from `/docs/en/models/overview`)
- https://platform.claude.com/docs/en/api/messages (Messages API reference; only the first ~40k characters were read verbatim, the rest through a summary)
- https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
- https://platform.claude.com/docs/en/build-with-claude/streaming
- https://platform.claude.com/docs/en/api/rate-limits
- https://platform.claude.com/docs/en/api/errors (partly read)

## Relevant findings

### Models (models/overview)

| Family | API ID / alias | Input $/MTok | Output $/MTok | Context | Max output |
|---|---|---|---|---|---|
| Claude Fable 5.2 | `claude-fable-5-2` | 8 | 40 | 1M | 128K |
| Claude Opus 5.5 | `claude-opus-5-5` | 4 | 20 | 1M | 128K |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | 2 | 10 | 1M | 128K |
| Claude Haiku 5.5 | `claude-haiku-5-5` | from 0.10 | from 0.50 | 1M | 128K |

- Cache reads are billed at 10% of the base input price (5% on Opus 5.5 and Sonnet 5.5). Batch requests are 50% off.
- The Messages API `model` field also accepts older IDs (for example `claude-sonnet-4-6`, `claude-haiku-4-5`). `claude-opus-4-5` is marked deprecated with end-of-life on January 22, 2027.

### Messages API (api/messages, tool-use/overview, streaming)

- Endpoint: `POST https://api.anthropic.com/v1/messages`.
- Example requests send the headers `x-api-key: $ANTHROPIC_API_KEY`, `anthropic-version: 2026-10-21`, and `content-type: application/json`.
- Body fields: `model`, `max_tokens`, `messages` (`role` `user`/`assistant`, string or content blocks), `system` (string or array of text blocks), `tools`, `tool_choice`, `stream`, `stop_sequences`, `metadata.user_id`, `thinking`, `output_config` (`effort`, and `format: {type: "json_schema", schema}` for structured outputs), `service_tier`.
- Response fields: `id`, `type: "message"`, `role: "assistant"`, `model`, `content`, `stop_reason`, `usage`.
- `stop_reason` values: `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, `model_context_window_exceeded`.
- `usage` fields: `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, and a `server_tool_use` breakdown.

### Tool use (tool-use/overview)

- A tool is defined as `{name, description, input_schema: {type: "object", properties, required}}`. Adding `strict: true` makes Claude's tool calls match the schema exactly.
- Flow: the model returns `stop_reason: "tool_use"` with a `tool_use` block (`id`, `name`, `input`). The application runs the tool and replies with a user message containing `{type: "tool_result", tool_use_id, content, is_error?}`.
- `tool_choice` options: `{type:"auto"}` (optionally with `disable_parallel_tool_use`), `{type:"any"}`, `{type:"tool", name}`, `{type:"none"}`.
- The errors page notes that `tool_choice` `any` or `tool` is rejected with a 400 on several current models, including Opus 5.5 and Sonnet 5.5. **Use `auto` with these models.**

### Streaming (build-with-claude/streaming)

- Set `"stream": true` to receive server-sent events.
- Event order: `message_start` → (`content_block_start`, `content_block_delta`*, `content_block_stop`) per block → `message_delta` → `message_stop`. `ping` events can arrive at any point, and an `error` event (for example `overloaded_error`) can arrive mid-stream.
- Delta types: `text_delta`, `input_json_delta` (concatenate `partial_json`, then parse at `content_block_stop`), and `thinking_delta`.
- `usage` in `message_delta` is cumulative.

### Rate limits and errors (api/rate-limits, api/errors)

- Rate-limit headers: `retry-after`, plus `anthropic-ratelimit-{requests,tokens,input-tokens,output-tokens}-{limit,remaining,reset}`.
- Limits are applied per tier and per model class as RPM, ITPM, and OTPM. Cache reads do not count toward ITPM.
- Monthly spend caps per tier are listed (Start $500, Build $1,000, Scale $200,000).
- Error body: `{"type":"error","error":{"type","message"},"request_id"}`.
- Error codes: 400 `invalid_request_error`, 401 `authentication_error`, 403 `permission_error`, 404, 409, 413 `request_too_large`, 429 `rate_limit_error`, 500 `api_error`, 504 `timeout_error`, 529 `overloaded_error`.
- Retry guidance: honor `x-should-retry` and `retry-after`, and back off exponentially from 0.5 s to 8 s with a retry limit. A spend-cap 429 (`enforced_spend_limit_reached`) has no `retry-after` and will keep failing until spend resets.

## Technical limitations

- Every request is stateless. Conversation history, agent instructions, and knowledge must be re-sent on each call, which is why prompt caching matters for long agent prompts.
- The API key must stay server-side. A browser must never call the API directly with it.
- Netlify synchronous functions have short timeouts (see `netlify.md`). Long generations need streaming or background functions.

## Architecture implications for HotelSync

1. **Alias → ID mapping** for the Development Agent Console: `opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`. Keep the mapping in one server-side config file so a model retirement is a single-line change.
2. Code proposals should use **structured output**: a strict tool such as `propose_code_change` with a JSON schema of `{summary, files:[{path, action, content}]}`. The server then validates paths and content and computes the diff itself. The model's own diff text is never trusted.
3. Hotel operations agents call **only server-defined business tools** (`tool_choice: auto`). Every `tool_use` is authorized and validated server-side before execution.
4. Every call records `usage` in `ai_usage_records` and enforces per-user and per-day token or cost budgets before the call is made. This covers "unbounded consumption".
5. The existing Python prototype defaults to `claude-sonnet-5-5`, which is consistent with these findings.

## Recommended implementation

- Netlify Function `dev-agent-chat` uses `fetch` (or `@anthropic-ai/sdk`) with model, system prompt, and knowledge excerpts. It applies prompt caching to the static system prefix, persists messages, and records usage.
- Use streaming for chat, and a background function for proposal generation when a response may exceed the synchronous limit.
- If `ANTHROPIC_API_KEY` is absent, the console must say "AI provider not configured" and must not fabricate replies. Any development-only simulated response must be clearly labelled as simulated.

## Open questions and decisions

- **Open:** the per-day spending cap for the academic demo. Proposed: $5/day for development agents and $2/day for hotel agents, configurable by environment variable.
- **Open:** whether to use the official TypeScript SDK or raw `fetch` (smaller bundle). Decide in Phase 6.

## Research blockers

- The API-key security pages and the context-windows page were not fetched. The Messages and Errors pages were only partly read verbatim.
