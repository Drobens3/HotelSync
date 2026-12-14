# Example: Weather client with cache, timeout and validation

**Agent:** Miles (`api-integration-engineer`)  
**Purpose:** Reusable client: validation, 15-min cache, stale-on-error, timeout → 'unavailable' (never invented data), WMO text.

**Files:** `expected.json`, `run.sh`, `test.mjs`, `weather.mjs`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py api-integration-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `[MOCKED] PASS second call served from cache`
- `[MOCKED] PASS timeout → unavailable`
- `[LIVE] PASS real Open-Meteo response`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
[MOCKED] PASS miss → parsed {
  temp: 76.8,
  feelsLike: 79.1,
  wind: 9.4,
  condition: 'Partly cloudy',
  units: { temperature_2m: '°F' }
} {
  date: '2026-12-14',
  high: 79,
  low: 69,
  rainChance: 55,
  condition: 'Slight rain'
}
[MOCKED] PASS second call served from cache, fetch calls = 1
[MOCKED] PASS TTL expiry refetches
[MOCKED] PASS timeout → unavailable (no invented data) { unavailable: true, reason: 'timeout' }
[MOCKED] PASS API error surfaced: open_meteo_400: Latitude must be in range of -90 to 90°. Given: 999.0.
[MOCKED] PASS invalid coordinates rejected before any request
[LIVE] PASS real Open-Meteo response: {"asOf":"2026-12-14T08:15","current":{"temp":77.6,"feelsLike":80.8,"wind":15.8,"condition":"Overcast","units":{"time":"iso8601","interval":"seconds","temperature_2m":"°F","apparent_temperature":"°F","precipitation":"mm","weather_code":"wmo code","wind_speed_10m":"mp/h","is_day":""}},"daily":[{"date":"2026-12-14","high":80,"low":75.6,"rainChance":17,"condition":"Slight rain showers"},{"date":"2026-12-15","high":80.1,"low":64.3,"rainChance":90,"condition":"Violent rain showers"},{"date":"2026-12-16","high":72.7,"low":62.5,"rainChance":90,"condition":"Moderate rain showers"}]}
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Node's fetch needs NODE_USE_ENV_PROXY=1 behind this container's proxy. Without it the live call correctly returned {unavailable:true} instead of fake data (observed during development).
