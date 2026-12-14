# Example: Availability search

**Agent:** Alex (`full-stack-engineer`)  
**Purpose:** Half-open interval overlap, cancelled stays ignored, out-of-service rooms excluded.

**Files:** `availability.mts`, `expected.json`, `run.sh`, `test.mts`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py full-stack-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `PASS back-to-back stay allowed`
- `PASS zero-night search rejected`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
PASS overlap excludes 101; cancelled stay does not block 102; out-of-service 201 excluded
PASS back-to-back stay allowed (departure day = next arrival)
PASS type filter
PASS zero-night search rejected
NOTE: the database exclusion constraint remains the final guard against races (see database-engineer example 01).
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

In-memory; the DB constraint remains the final guard against races.
