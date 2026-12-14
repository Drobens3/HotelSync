# Example: Internal link check

**Agent:** Echo (`documentation-validator`)  
**Purpose:** Validate all relative Markdown links in the repository.

**Files:** `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py documentation-validator`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `broken internal: 0`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
markdown files: 213, links: 642, external: 18, broken internal: 0
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

External URLs are counted but only checked with --external (network-dependent).
