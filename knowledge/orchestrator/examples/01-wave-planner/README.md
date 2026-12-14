# Example: Wave planner

**Agent:** Kai (`orchestrator`)  
**Purpose:** Compute parallel execution waves from task dependencies and detect cycles.

**Files:** `expected.json`, `run.sh`, `wave_planner.py`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py orchestrator`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `Wave 1 (parallel x4)`
- `Wave 5`
- `cycle detected`

## Actual output

Recorded automatically at **2026-12-14 03:13 UTC** (exit code 0):

```text
Wave 1 (parallel x4): Ellis → schema: reservations/rooms/folios; Wren → check-in flow design; Miles → weather service; Sage → auth helper for functions
Wave 2 (parallel x2): Alex → reservation + front desk API; Alex → dashboard weather widget
Wave 3 (parallel x2): Alex → front desk UI; Vera → security review
Wave 4 (parallel x2): Sable → visual polish; Quinn → QA e2e tests
Wave 5 (parallel x1): Echo → docs + link check
Cycle check: cycle detected among: {'b', 'a'}
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Estimates are illustrative; the same agent appearing twice in one wave (Alex, wave 2) means those two tasks run sequentially inside that agent or must be split between agents.
