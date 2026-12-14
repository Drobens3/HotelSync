# Interview 02: API Integration Engineer (Miles)

| | |
|---|---|
| Interviewee | Miles (`api-integration-engineer`), HotelSync Team A |
| Question (verbatim) | "@agent-api-integration-engineer Call the Open-Meteo API for a demonstration hotel in South Florida. Show the exact request URL, a sample of the actual API response, the fields HotelSync will use, and how weather information will be displayed and used by the Concierge Agent." |
| Date | 2026-12-14 |
| Context | Conducted in the Claude Code build session at the owner's request |
| UTC time of live request | 2026-12-14T09:27:39Z (first attempt reset by the proxy; the retry seconds later returned HTTP 200) |

## 1. Demonstration property

HotelSync Grand Hotel (fictional), Miami Beach: latitude 25.7907, longitude -80.1300, timezone `America/New_York`. Source: `docs/DATABASE.md` (demo-data location).

## 2. Exact request URL (GET, no API key, free tier)

```
https://api.open-meteo.com/v1/forecast?latitude=25.7907&longitude=-80.13&timezone=America%2FNew_York&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&forecast_days=3
```

Command: `curl -sS --max-time 20 "<URL>"`. Attempt 1 failed with `curl: (35) Recv failure: Connection reset by peer`. Attempt 2 returned `HTTP 200`. Nothing below is invented or edited, except that the JSON is reformatted.

## 3. Actual response (reformatted, complete for this request)

```json
{
  "latitude": 25.814812, "longitude": -80.12985,
  "generationtime_ms": 94.6493148803711,
  "utc_offset_seconds": -18000,
  "timezone": "America/New_York", "timezone_abbreviation": "GMT-5",
  "elevation": 6.0,
  "current_units": { "temperature_2m": "°C", "relative_humidity_2m": "%",
    "apparent_temperature": "°C", "precipitation": "mm",
    "weather_code": "wmo code", "wind_speed_10m": "km/h", "wind_direction_10m": "°" },
  "current": { "time": "2026-12-14T04:15", "interval": 900,
    "temperature_2m": 24.8, "relative_humidity_2m": 87,
    "apparent_temperature": 25.6, "precipitation": 0.00,
    "weather_code": 3, "wind_speed_10m": 30.3, "wind_direction_10m": 147 },
  "daily": {
    "time": ["2026-12-14", "2026-12-15", "2026-12-16"],
    "weather_code": [3, 63, 81],
    "temperature_2m_max": [27.1, 26.7, 22.1],
    "temperature_2m_min": [24.6, 17.9, 15.6],
    "precipitation_probability_max": [33, 90, 90],
    "uv_index_max": [4.90, 2.75, 3.40] }
}
```

Observations:
- The API snaps to a model grid cell: it answered for 25.814812, -80.12985 (about 2.7 km north of the request), elevation 6 m. The UI should say "forecast for the property area", not claim a point reading.
- `current.time` is local to the requested timezone (04:15 EST, consistent with the 09:27Z request time).
- WMO codes (my mapping, to be implemented in code): 3 = overcast, 63 = moderate rain, 81 = moderate rain showers.

## 4. Fields HotelSync will use

| Field | Use |
|---|---|
| `current.temperature_2m`, `apparent_temperature` | Widget headline and "feels like" (convert to °F per property preference) |
| `current.relative_humidity_2m`, `wind_speed_10m`, `wind_direction_10m` | Widget details (km/h to mph conversion in code) |
| `current.precipitation`, `current.weather_code` | Condition text and icon via a WMO lookup table in code |
| `current.time`, `utc_offset_seconds`, `timezone` | "As of" label in the property's timezone |
| `daily.*` (3 to 7 days) | Forecast strip: min/max, rain probability, UV, condition |

That is 7 current and 5 daily variables. I keep each request at 10 variables or fewer, per the skill guidance (more costs extra quota). Unused fields are dropped after validation.

## 5. Server-side handling

- Only a Netlify Function (`/api/weather`) calls Open-Meteo, never the browser.
- Timeout of 5 s. The JSON is validated against a schema, and HTTP 400 `{error:true, reason}` is handled.
- Cache is keyed by lat/lon rounded to 2 decimals plus units, for about 15 minutes. If the API fails, stale data is served with an "as of" stamp. If there is no cache either, the UI shows "Weather unavailable". Values are never fabricated or hardcoded.
- The caller must be authenticated, and the property's coordinates are read from the database through RLS, not taken from the client.

## 6. Display plan

- **Dashboard widget** (Alex builds, Sable/Wren style it): current condition icon and text, temperature, feels like, wind, humidity, a 3-day strip, and an "Updated HH:MM (property time)" line. Units follow the property setting.
- **Attribution**, always visible in the widget: "Weather data by Open-Meteo.com", linked to https://open-meteo.com/ (CC BY 4.0).
- **Errors:** "Weather unavailable" or stale data with a label, with an accessible text alternative to icons (contrast at least 4.5:1).

## 7. Concierge Agent usage

- **Tool-based:** the Concierge calls a read-only `get_weather` tool. It takes no free-form coordinates, because the property is resolved server-side from the session. The Concierge does not call Open-Meteo itself.
- **Tenant-scoped:** the tool authorizes the caller's organization and property membership server-side and returns only that property's cached forecast. Every call is audit-logged.
- **Untrusted data:** the tool output is delimited as external data in the prompt. It is structured numbers and mapped text, not free text from the API, and it cannot grant tools or permissions. The Concierge phrases advice from it, for example "Rain is likely tomorrow (90%), so consider indoor options". It does not make promises, and it states the forecast time.
- **Failure behavior:** if the tool returns "unavailable", the Concierge says it cannot check the weather now. It does not guess.

## 8. Licensing

The free API is for non-commercial use, and attribution is required (CC BY 4.0). A production SaaS needs the commercial customer API (`customer-api.open-meteo.com` plus an API key stored only as a Netlify secret). This is a cost decision for the owner.

## 9. Not verified

- The WMO code mapping and the 5 s timeout and cache behavior are the planned design. They are not implemented here (the project is at the interview stop).
- I did not re-read the full knowledge folder or the Open-Meteo terms in this session, so the licensing wording follows `CLAUDE.md` and the skill text. Echo or I can verify it against the official terms page before the build.
- This is one live sample. Rate limits and other conditions were not tested.
