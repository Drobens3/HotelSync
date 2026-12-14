# Example: Netlify function budget

**Agent:** Rowan (`software-architect`)  
**Purpose:** Check planned operations against Netlify Free-plan function limits and the deploy-credit budget.

**Files:** `budget.py`, `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py software-architect`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `FAIL dev agent code proposal (large context)`
- `OK   dev agent code proposal (background)`
- `at most 20 deploys/month`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
OK   dashboard metrics query                    sync         1.5s/60s  0.05MB/6MB
OK   weather (cache miss)                       sync         1.0s/60s  0.01MB/6MB
OK   hotel agent chat turn (streamed)           stream        25s/60s  0.1MB/20MB
OK   dev agent chat turn (streamed)             stream        40s/60s  0.2MB/20MB
FAIL dev agent code proposal (large context)    sync          95s/60s  0.3MB/6MB
OK   dev agent code proposal (background)       background    95s/900s  0.3MB/6MB
Free plan: 300 credits/month ÷ 15 per production deploy = at most 20 deploys/month (before bandwidth/compute) → batch console commits; avoid redeploy loops.
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Durations are estimates, not measurements.
