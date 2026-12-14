# Example: Mobile layout + axe accessibility smoke test

**Agent:** Quinn (`qa-engineer`)  
**Purpose:** No horizontal overflow at phone widths; axe-core WCAG A/AA scan; deliberately broken variant must fail.

**Files:** `expected.json`, `run.sh`, `smoke.mjs`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py qa-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `iPhone 13 [good] viewport=390px horizontalOverflow=false axeViolations=0`
- `Pixel 7 [bad]`
- `color-contrast (serious)`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
axe-core 4.14.1
(node:29384) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
Pixel 7 [good] viewport=412px horizontalOverflow=false axeViolations=0
iPhone 13 [good] viewport=390px horizontalOverflow=false axeViolations=0
Pixel 7 [bad] viewport=412px horizontalOverflow=false axeViolations=2
   - color-contrast (serious): Elements must meet minimum color contrast ratio thresholds
   - image-alt (critical): Images must have alternative text
(node:29366) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:29373) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

axe-core downloaded from npm into a cache outside the repository on first run.
