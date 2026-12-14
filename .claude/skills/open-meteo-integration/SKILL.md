---
name: open-meteo-integration
description: "Integrate the Open-Meteo Forecast API for HotelSync weather: server-side requests, validation, caching, timeouts, units, WMO codes, attribution and licensing."
---

# Skill: Open Meteo Integration

**Skill name:** `open-meteo-integration`
**Used by:** Miles (`api-integration-engineer`), Alex (`full-stack-engineer`)

## Purpose

Show real weather at each property and give the Concierge Agent trustworthy forecast data.

## When to use it

- Building the weather Function, dashboard widget or Concierge weather tool.
- Testing weather behavior.

## Required practices

1. Endpoint `https://api.open-meteo.com/v1/forecast` with `latitude`, `longitude`, `timezone` (property IANA zone), `current=...`, `daily=...`, `forecast_days` (see `docs/research/open-meteo.md`).
2. Request with a timeout (e.g. 5 s via `AbortSignal.timeout`).
3. Validate the JSON shape; on HTTP 400 read `{error:true, reason}`.
4. Cache per (lat/lon rounded to 2 decimals, units) for ~15 minutes; serve stale data with an 'as of' timestamp if the API fails.
5. Map numeric WMO `weather_code` to text/icons in code.
6. Display attribution: `Weather data by Open-Meteo.com` linked to https://open-meteo.com/ (CC BY 4.0).

## Implementation guidelines

- Ask for metric and convert in code, or pass `temperature_unit=fahrenheit&wind_speed_unit=mph` per property preference.
- Keep ≤10 variables per request (more costs extra quota units).
- Free API is non-commercial; production SaaS needs the customer API (`customer-api.open-meteo.com` + `apikey`).

## Security considerations

- Call only from Functions (per-IP limits are shared on Netlify).
- Never fabricate weather if the API fails — show 'unavailable'.

## Validation checklist

- [ ] Real request verified.
- [ ] Timeout + error path tested (mocked).
- [ ] Cache hit/miss tested.
- [ ] Attribution visible.

## Relevant examples

- `knowledge/api-integration-engineer/examples/01-live-forecast-request/` (executed, live).
- `knowledge/api-integration-engineer/examples/02-weather-client-with-cache/` (executed, mocked + live).
