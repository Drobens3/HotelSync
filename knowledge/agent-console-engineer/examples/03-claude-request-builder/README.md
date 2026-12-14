# Example: Claude request builder from real agent files

**Agent:** Nova (`agent-console-engineer`)  
**Purpose:** Build — but not send — the Messages API request for an agent from .claude/agents, its skills and knowledge folder, with alias → model ID mapping.

**Files:** `build_request.mjs`, `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py agent-console-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `"model": "claude-sonnet-5-5"`
- `"sent": false`
- `claude-haiku-5-5`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
(node:29099) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
{
  "agent": "ui-designer-apple-liquid-glass",
  "alias": "sonnet",
  "model": "claude-sonnet-5-5",
  "skills": [
    "apple-liquid-glass-ui",
    "apple-human-interface-guidelines",
    "accessibility",
    "frontend-development"
  ],
  "knowledge_files": 5,
  "system_chars": 17240,
  "approx_tokens": 4310,
  "tools": [
    "propose_code_change"
  ],
  "sent": false
}
  "agent": "documentation-validator",
  "model": "claude-haiku-5-5",
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Request is not sent: ANTHROPIC_API_KEY is intentionally not available in this environment.
