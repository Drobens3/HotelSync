# Example: Playwright test runner: offline + mocked API

**Agent:** Quinn (`qa-engineer`)  
**Purpose:** @playwright/test across desktop, Pixel 7 and iPhone 13 (Chromium) projects.

**Files:** `expected.json`, `offline.spec.cjs`, `playwright.config.cjs`, `run.sh`, `test-results/.last-run.json`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py qa-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `6 passed`

## Actual output

Recorded automatically at **2026-12-14 11:30 UTC** (exit code 0):

```text
Running 6 tests using 2 workers
  ✓  1 [pixel-7] › offline.spec.cjs:12:1 › offline banner appears and mutating actions are disabled (143ms)
  ✓  2 [desktop-chromium] › offline.spec.cjs:12:1 › offline banner appears and mutating actions are disabled (135ms)
  ✓  3 [pixel-7] › offline.spec.cjs:22:1 › mocked API: reservation create shows server result, never a fake success (148ms)
  ✓  4 [desktop-chromium] › offline.spec.cjs:22:1 › mocked API: reservation create shows server result, never a fake success (127ms)
  ✓  5 [iphone-13-chromium] › offline.spec.cjs:12:1 › offline banner appears and mutating actions are disabled (105ms)
  ✓  6 [iphone-13-chromium] › offline.spec.cjs:22:1 › mocked API: reservation create shows server result, never a fake success (131ms)
  6 passed (1.6s)
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

MOCKED API via page.route; WebKit not installed so iPhone project runs on Chromium.
