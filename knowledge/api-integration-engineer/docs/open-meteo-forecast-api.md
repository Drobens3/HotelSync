# Open-Meteo Forecast API

**Official source(s):**
- https://open-meteo.com/en/docs
- https://api.open-meteo.com/v1/forecast

**Date retrieved:** 2026-12-14  
**Prepared for:** Miles (`api-integration-engineer`)

## Relevant technical information

- Endpoint `https://api.open-meteo.com/v1/forecast`, no API key. Params: `latitude`, `longitude`, `current`, `hourly`, `daily`, `timezone` (IANA or `auto`; required with `daily`), `temperature_unit=fahrenheit`, `wind_speed_unit=kmh|ms|mph|kn`, `precipitation_unit=inch`, `forecast_days` 0–16, `past_days`.
- Response: `current_units`, `current{time, interval, …}`, `daily_units`, `daily{time[], …}`, `timezone`, `utc_offset_seconds`.
- Weather is reported as numeric WMO `weather_code`; text mapping is the client's job.
- Errors: HTTP 400 with `{"error": true, "reason": "…"}` (verified live 2026-12-14).

## Implementation guidance for HotelSync

- Request ≤10 variables per call (more costs extra quota units).
- Use the property's coordinates + timezone; cache ~15 min.

## Known limitations

- Data is for the nearest grid cell (≈2–3 km); wind unit label is returned as `mp/h`.
