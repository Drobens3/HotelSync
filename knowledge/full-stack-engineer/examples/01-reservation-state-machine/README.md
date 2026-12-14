# Example: Reservation state machine

**Agent:** Alex (`full-stack-engineer`)  
**Purpose:** Allowed transitions, check-in room readiness rules, check-out side effects (dirty room + housekeeping task).

**Files:** `expected.json`, `reservation.mts`, `run.sh`, `test.mts`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py full-stack-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `PASS check-in dirty room`
- `PASS check-out creates housekeeping task`

## Actual output

Recorded automatically at **2026-12-14 03:13 UTC** (exit code 0):

```text
PASS check-in confirmed, clean room: {"ok":true,"status":"checked_in","effects":[{"type":"history","from":"confirmed","to":"checked_in"},{"type":"room_update","room":"1204","patch":{"occupancy":"occupied"}}]}
PASS check-in dirty room: {"ok":false,"error":"room 1204 is dirty"}
PASS check-in out-of-service room: {"ok":false,"error":"room 1204 is out_of_service"}
PASS early arrival: {"ok":false,"error":"early arrival requires approval"}
PASS check-out pending: {"ok":false,"error":"cannot check_out a pending reservation"}
PASS cancel checked-in: {"ok":false,"error":"cannot cancel a checked_in reservation"}
PASS check-out creates housekeeping task + marks room dirty: {"ok":true,"status":"checked_out","effects":[{"type":"history","from":"checked_in","to":"checked_out"},{"type":"room_update","room":"1204","patch":{"occupancy":"vacant","housekeeping":"dirty"}},{"type":"housekeeping_task","room":"1204","priority":"high"}]}
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Pure logic; persistence and transactions come in Phase 4.
