# Example: Real Open-Meteo error responses

**Agent:** Miles (`api-integration-engineer`)  
**Purpose:** Capture the API's real error body and status for invalid input.

**Files:** `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py api-integration-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `Latitude must be in range of -90 to 90`
- `HTTP 400`

## Actual output

Recorded automatically at **2026-12-14 03:13 UTC** (exit code 0):

```text
GET https://api.open-meteo.com/v1/forecast?latitude=999&longitude=-80.13&current=temperature_2m
{"reason":"Latitude must be in range of -90 to 90°. Given: 999.0.","error":true}
HTTP 400
GET https://api.open-meteo.com/v1/forecast?latitude=25.79&longitude=-80.13&current=not_a_variable
{"error":true,"reason":"Invalid value: Cannot initialize SurfacePressureAndHeightVariable<VariableAndPreviousDay, VariableOrSpread<ForecastPressureVariable>, ForecastHeightVariable> from invalid String value not_a_variable"}
HTTP 400
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

LIVE network call.
