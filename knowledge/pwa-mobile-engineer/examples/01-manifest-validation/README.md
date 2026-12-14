# Example: Manifest validation

**Agent:** Pip (`pwa-mobile-engineer`)  
**Purpose:** Validate the proposed HotelSync manifest against installability criteria; negative case.

**Files:** `expected.json`, `manifest.webmanifest`, `run.sh`, `validate_manifest.py`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py pwa-mobile-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `10 passed, 0 failed`
- `FAIL icons include 192x192 and 512x512`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
## HotelSync manifest
OK   name or short_name present
OK   short_name fits home screen (<= 12 chars)
OK   icons include 192x192 and 512x512
OK   maskable icon present (Android adaptive icons)
OK   start_url present
OK   display is standalone/fullscreen/minimal-ui
OK   prefer_related_applications absent/false
OK   id present (recommended)
OK   theme_color is a hex color
OK   background_color is a hex color
10 passed, 0 failed
exit=0
## negative: missing 512 icon, display=browser
FAIL icons include 192x192 and 512x512
FAIL maskable icon present (Android adaptive icons)
FAIL display is standalone/fullscreen/minimal-ui
7 passed, 3 failed
exit=1
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Icons referenced do not exist yet (Phase 7).
