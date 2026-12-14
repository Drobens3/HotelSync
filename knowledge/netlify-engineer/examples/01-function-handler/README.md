# Example: Netlify Function handler (modern syntax)

**Agent:** Finn (`netlify-engineer`)  
**Purpose:** Invoke a TypeScript function with standard Request objects: 401, 400, 200 paths with no-store caching.

**Files:** `expected.json`, `invoke.mts`, `run.sh`, `weather.mts`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py netlify-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `no token: HTTP 401`
- `bad property id: HTTP 400`
- `valid: HTTP 200`

## Actual output

Recorded automatically at **2026-12-14 11:30 UTC** (exit code 0):

```text
config: {"path":"/api/weather","method":["GET"]}
no token: HTTP 401 cache-control=no-store {"error":{"code":"unauthenticated","message":"Sign in required"}}
bad property id: HTTP 400 cache-control=no-store {"error":{"code":"invalid_property","message":"propertyId must be a UUID"}}
valid: HTTP 200 cache-control=no-store {"propertyId":"3f1d2c4b-1111-4a2b-9c3d-123456789abc","note":"token verification + weather lookup happen here"}
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Run with Node type stripping, not the Netlify CLI; Context/Config types stubbed.
