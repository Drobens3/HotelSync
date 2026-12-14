# Example: Service worker offline fallback (Chromium)

**Agent:** Pip (`pwa-mobile-engineer`)  
**Purpose:** Register a SW in Pixel 7 emulation, verify /api is not cached, offline indicator, offline navigation fallback, honest API failure.

**Files:** `expected.json`, `run.sh`, `site/about.html`, `site/index.html`, `site/manifest.webmanifest`, `site/offline.html`, `site/sw.js`, `test.mjs`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py pwa-mobile-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `PASS service worker registered`
- `PASS /api/* responses are not in Cache Storage`
- `PASS uncached page offline → fallback`
- `PASS API call offline fails honestly`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
(node:29240) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
PASS service worker registered and controlling the page (Pixel 7 emulation, Chromium)
PASS /api/* responses are not in Cache Storage. Cached: [ '/', '/index.html', '/offline.html', '/manifest.webmanifest' ]
PASS offline indicator shown: offline
PASS uncached page offline → fallback: "You are offline"
PASS API call offline fails honestly: network error: Failed to fetch
(node:29229) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Chromium only (WebKit/Safari not installed). During development this test caught a real bug: the inline script used the global `status` (window.status) instead of the #status element.
