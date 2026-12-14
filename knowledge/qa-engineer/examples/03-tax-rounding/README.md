# Example: Tax rounding unit tests

**Agent:** Quinn (`qa-engineer`)  
**Purpose:** Integer minor-unit tax with half-up rounding; shows float pitfall.

**Files:** `expected.json`, `run.sh`, `tax.py`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py qa-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `Ran 7 tests`
- `OK`

## Actual output

Recorded automatically at **2026-12-14 11:30 UTC** (exit code 0):

```text
test_exact_half (__main__.TaxTests.test_exact_half) ... ok
test_float_trap (__main__.TaxTests.test_float_trap) ... ok
test_half_up (__main__.TaxTests.test_half_up) ... ok
test_negative_rejected (__main__.TaxTests.test_negative_rejected) ... ok
test_room_night (__main__.TaxTests.test_room_night) ... ok
test_round_down (__main__.TaxTests.test_round_down) ... ok
test_sum_of_lines (__main__.TaxTests.test_sum_of_lines) ... ok

----------------------------------------------------------------------
Ran 7 tests in 0.000s

OK
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Rounding policy (half-up per line) is an assumption to confirm per jurisdiction.
