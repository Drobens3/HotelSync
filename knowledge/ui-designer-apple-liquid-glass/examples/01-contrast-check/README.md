# Example: Brand contrast check

**Agent:** Sable (`ui-designer-apple-liquid-glass`)  
**Purpose:** Compute WCAG contrast for brand color pairings in light and dark modes.

**Files:** `contrast.py`, `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py ui-designer-apple-liquid-glass`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `teal text on light bg                          2.38  FAIL`
- `white text on royal blue button                5.17  PASS`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
pair                                          ratio  small(4.5)  large/UI(3.0)
navy text on light bg                         17.06  PASS        PASS
royal blue text on light bg                    4.94  PASS        PASS
white text on royal blue button                5.17  PASS        PASS
teal text on light bg                          2.38  FAIL        FAIL
teal-700 text on light bg (candidate fix)      5.23  PASS        PASS
light text on dark bg                         19.28  PASS        PASS
royal blue text on dark bg                     3.90  FAIL        PASS
blue-400 text on dark bg (candidate fix)       7.93  PASS        PASS
teal text on dark bg                           8.10  PASS        PASS
white text on navy sidebar                    17.85  PASS        PASS
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Solid colors only; contrast on translucent glass depends on the backdrop.
