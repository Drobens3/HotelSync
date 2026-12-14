# Example: Tap target audit (iPhone 13 viewport)

**Agent:** Wren (`ux-designer-apple-hig`)  
**Purpose:** Measure interactive element sizes against the 44×44 guideline.

**Files:** `audit.mjs`, `expected.json`, `page.html`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py ux-designer-apple-hig`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `FAIL button "More actions"     28x28`
- `6/8 targets meet 44x44`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
(node:29846) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
OK   button "Check in guest"   124x44
FAIL button "More actions"     28x28
FAIL a      "details"          37x15
OK   a      "Dashboard"        83x48
OK   a      "Front Desk"       77x48
OK   a      "Rooms"            77x48
OK   a      "Agents"           77x48
OK   a      "More"             77x48
6/8 targets meet 44x44 (viewport 390x664, defaultBrowserType webkit replaced by chromium)
(node:29835) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Chromium with iPhone 13 viewport, not real Safari.
