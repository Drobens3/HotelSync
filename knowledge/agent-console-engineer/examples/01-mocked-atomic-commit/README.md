# Example: Mocked approval → atomic commit workflow

**Agent:** Nova (`agent-console-engineer`)  
**Purpose:** Local mock of the GitHub Git Data API: approve → exactly one commit; non-admin, hash mismatch, duplicate, stale, rejected and expired proposals → no commit.

**Files:** `expected.json`, `run.sh`, `workflow.mjs`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py agent-console-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `PASS non-admin approval refused`
- `PASS duplicate approval refused`
- `PASS stale proposal refused`
- `total commits created: 1 (expected 1)`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
(node:29081) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.
(Use `node --trace-warnings ...` to show where the warning was created)
PASS non-admin approval refused: { ok: false, reason: 'forbidden' }
PASS approval for different content refused: { ok: false, reason: 'hash_mismatch' }
PASS approved → one commit: cb7dd9a1a calls: [
  'GET /git/ref/heads/main',
  'GET /git/commits/c0',
  'POST /git/blobs',
  'POST /git/trees',
  'POST /git/commits',
  'PATCH /git/refs/heads/main'
]
PASS duplicate approval refused: { ok: false, reason: 'not_pending' }
PASS stale proposal refused, no commit: { ok: false, reason: 'stale_base' }
PASS rejected proposal cannot be committed: { ok: false, reason: 'not_pending' }
PASS expired proposal refused: { ok: false, reason: 'expired' }
total commits created: 1 (expected 1)
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

MOCKED GitHub API (no github.com calls). The mock's 422 for non-fast-forward is an inference from the docs.
