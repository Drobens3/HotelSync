# Example: Validate agent frontmatter

**Agent:** Atlas (`agent-builder`)  
**Purpose:** Validate the real .claude/agents files, skills and knowledge folders; prove the validator rejects a rogue agent.

**Files:** `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py agent-builder`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `OK — all checks passed`
- `ERROR rogue: invalid model gpt-5`
- `bypassPermissions is forbidden`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
supabase-auth-engineer           sonnet  skills=4 tools=Read, Grep, Glob, Edit, Write, Bash, WebFetch
  ui-designer-apple-liquid-glass   sonnet  skills=4 tools=Read, Grep, Glob, Edit, Write, Bash, WebFetch
  ux-designer-apple-hig            sonnet  skills=4 tools=Read, Grep, Glob, Edit, Write, Bash, WebFetch
OK — all checks passed
## negative case: broken agent file in a temporary copy of the repo layout
ERROR rogue: invalid model gpt-5
ERROR rogue: unknown tools ['Shell']
ERROR rogue: skill 'hacking' does not exist
ERROR rogue: bypassPermissions is forbidden
ERROR rogue: missing section '## Before you answer'
ERROR rogue: missing section '## Role'
ERROR rogue: missing section '## Responsibilities'
ERROR rogue: missing section '## Authorized tools'
ERROR rogue: missing section '## Restrictions'
ERROR rogue: missing section '## Required knowledge'
ERROR rogue: missing section '## Collaboration rules'
ERROR rogue: missing section '## Expected deliverables'
ERROR rogue: missing section '## Review responsibilities'
ERROR rogue: knowledge/rogue/README.md missing
ERROR rogue: knowledge/rogue/docs/ has no notes
ERROR rogue: fewer than 2 examples
16 error(s)
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Validator checks a curated tool-name list; the Claude Code docs do not publish a complete catalogue.
