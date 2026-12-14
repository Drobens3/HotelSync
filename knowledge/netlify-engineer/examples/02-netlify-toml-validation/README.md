# Example: netlify.toml validation

**Agent:** Finn (`netlify-engineer`)  
**Purpose:** Validate the proposed netlify.toml (redirect order, security headers, SW caching, no secrets) and a bad config.

**Files:** `expected.json`, `netlify.example.toml`, `run.sh`, `validate_toml.py`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py netlify-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `9 passed, 0 failed`
- `FAIL no secrets in netlify.toml`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
## proposed config
OK   build.command set
OK   build.publish set
OK   functions.directory = netlify/functions
OK   SPA fallback is the last redirect
OK   security header X-Content-Type-Options
OK   security header Referrer-Policy
OK   security header Strict-Transport-Security
OK   service worker not long-cached
OK   no secrets in netlify.toml (env vars set in Netlify UI)
9 passed, 0 failed
exit=0
## negative case: secret pasted into toml + SPA fallback first
FAIL SPA fallback is the last redirect
FAIL security header X-Content-Type-Options
FAIL security header Referrer-Policy
FAIL security header Strict-Transport-Security
FAIL service worker not long-cached
FAIL no secrets in netlify.toml (env vars set in Netlify UI)
3 passed, 6 failed
exit=1
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Rules are project conventions; Netlify itself was not invoked.
