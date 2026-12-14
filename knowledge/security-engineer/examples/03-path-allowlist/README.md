# Example: Proposal path allow-list

**Agent:** Vera (`security-engineer`)  
**Purpose:** Reject traversal, absolute paths, denied areas (auth, functions, migrations, workflows, allow-list itself) before any GitHub call.

**Files:** `allowlist.mjs`, `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py security-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `all 12 path cases passed`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
(node:29514) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
PASS "src/components/weather/WeatherCard.tsx" -> ok
PASS "docs/how-it-works.md" -> ok
PASS "../etc/passwd" -> traversal_or_not_normalized
PASS "src/components/weather/../../../netlify.toml" -> traversal_or_not_normalized
PASS "/etc/passwd" -> absolute
PASS ".github/workflows/deploy.yml" -> traversal_or_not_normalized
PASS "netlify/functions/dev-approve.mts" -> denied
PASS "supabase/migrations/0002.sql" -> denied
PASS "src/components/dashboard/AuthGate.tsx" -> denied
PASS "src/lib/proposal-allowlist.ts" -> denied
PASS "src/services/payments.ts" -> not_allowlisted
PASS "docs\\..\\secrets.md" -> invalid_chars
all 12 path cases passed
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Example allow-list; the real list is defined in Phase 6 and reviewed by Vera.
