# Example: Pre-commit secret scan

**Agent:** Vera (`security-engineer`)  
**Purpose:** Detect key-shaped strings; verify the repository is clean.

**Files:** `expected.json`, `fixtures/clean_config.ts`, `run.sh`, `secret_scan.py`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py security-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `anthropic_key`
- `github_classic_pat`
- `exit=1`
- `0 finding(s) ⏎ exit=0`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
## leaky fixture (expect 2 findings, exit 1)
SECRET? <tmp>/leaky_config.ts:1 anthropic_key sk-ant-u8jzP…
SECRET? <tmp>/leaky_config.ts:2 github_classic_pat ghp_ocJ2isAj…
scanned 1 files, 2 finding(s)
exit=1
## clean fixture (expect 0 findings, exit 0)
scanned 1 files, 0 finding(s)
exit=0
## whole repository, git-tracked files (expect 0 findings)
scanned 742 files, 0 finding(s)
exit=0
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Pattern-based; cannot detect secrets without a known format. Leaky fixture is generated at runtime so nothing key-shaped is committed.
