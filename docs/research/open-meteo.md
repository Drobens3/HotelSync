# Open-Meteo — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (curl of official docs and live API) for Miles (api-integration-engineer)

## Official sources

- https://open-meteo.com/en/docs (Weather Forecast API: parameters, variables, response, errors, WMO codes, data sources). Read as text and checked against the raw HTML.
- https://open-meteo.com/en/terms (Terms of Use, non-commercial definition, free-tier limits, privacy)
- https://open-meteo.com/en/pricing (plans, commercial endpoint, `apikey`, how API calls are counted)
- https://open-meteo.com/en/licence (CC BY 4.0, required attribution link, data sources, AGPLv3 server code)
- https://open-meteo.com/en/docs/geocoding-api (Geocoding API `/v1/search`)
- https://mcp-api.netlify.app/ (third-party "Vibe Coding API Directory". The Open-Meteo card comes from `https://mcp-api.netlify.app/data/apis.json`.)
- Live calls to `https://api.open-meteo.com/v1/forecast` and `https://geocoding-api.open-meteo.com/v1/search` on 2026-12-14 around 02:49 UTC (see "Live API verification").

## Relevant findings

### Endpoint and base URL
- Free endpoint: `https://api.open-meteo.com/v1/forecast`. The docs page's API URL examples use this, e.g. `https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&hourly=temperature_2m` (https://open-meteo.com/en/docs).
- "The API endpoint /v1/forecast accepts a geographical coordinate, a list of weather variables and responds with a JSON hourly weather forecast for 7 days." (https://open-meteo.com/en/docs)
- Commercial endpoint: `customer-api.open-meteo.com`. Requests add `&apikey=...`. "All parameters and response formats are otherwise identical to the free API." (https://open-meteo.com/en/pricing). The docs parameter table says `apikey` is "Only required to commercial use… The server URL requires the prefix customer-" (https://open-meteo.com/en/docs).
- The free API needs no API key or signup. The directory card says "Free for non-commercial use, no key" (https://mcp-api.netlify.app/data/apis.json).

### Query parameters (https://open-meteo.com/en/docs)
| Parameter | Format | Default | Notes |
|---|---|---|---|
| `latitude`, `longitude` | float, required | – | WGS84. Comma-separated for multiple locations (the response becomes a list). "For North and South America locations use negative longitudes." |
| `current` | string array | – | "A list of weather variables to get current conditions." |
| `hourly` | string array | – | Comma-separated values or repeated parameter. |
| `daily` | string array | – | "If daily weather variables are specified, parameter timezone is required." |
| `temperature_unit` | string | `celsius` | `fahrenheit` |
| `wind_speed_unit` | string | `kmh` | `ms`, `mph`, `kn` |
| `precipitation_unit` | string | `mm` | `inch` |
| `timeformat` | string | `iso8601` | `unixtime` |
| `timezone` | string | `GMT` | Any tz database name. "`auto` resolves the time zone from the coordinates." The UTC offset is resolved at request time. "Daylight saving time (DST) changes within the requested range are ignored." |
| `past_days` | int 0–92 | 0 | Include past days. |
| `forecast_days` | int 0–16 | 7 | Up to 16 days. |
| `forecast_hours`, `past_hours`, `forecast_minutely_15`, `past_minutely_15` | int >0 | – | Number of timesteps, counted from the current hour or 15-minute step. |
| `start_date`/`end_date`, `start_hour`/`end_hour` | ISO8601 | – | Explicit time interval. |
| `models` | string array | auto | Default `best_match` combines models. |
| `cell_selection` | string | `land` | `land`, `sea`, `nearest` |
| `elevation` | float | 90 m DEM | `nan` disables downscaling. |
| `apikey` | string | – | Commercial `customer-` host only. |

- "Additional optional URL parameters will be added. For API stability, no required parameters will be added in the future!" (https://open-meteo.com/en/docs)

### Variable names (https://open-meteo.com/en/docs)
- **Current**: the UI lists `temperature_2m`, `relative_humidity_2m`, `apparent_temperature`, `is_day`, `precipitation`, `rain`, `showers`, `snowfall`, `weather_code`, `cloud_cover`, `pressure_msl`, `surface_pressure`, `wind_speed_10m`, `wind_direction_10m` and `wind_gusts_10m`. "Current conditions are based on 15-minutely weather model data. Every weather variable available in hourly data, is available as current condition as well."
- **Hourly** (selected): `temperature_2m`, `relative_humidity_2m`, `dew_point_2m`, `apparent_temperature`, `precipitation_probability`, `precipitation`, `rain`, `showers`, `snowfall`, `snow_depth`, `weather_code`, `pressure_msl`, `surface_pressure`, `cloud_cover` (`_low/_mid/_high`), `visibility`, `wind_speed_10m`, `wind_direction_10m`, `wind_gusts_10m`, `uv_index`, `uv_index_clear_sky`, `is_day`, `sunshine_duration`.
  - Precipitation variables are sums over the preceding hour. `wind_gusts_10m` is the maximum of the preceding hour. `precipitation_probability` is "Probability of precipitation with more than 0.1 mm of the preceding hour", from ensemble models at about 27 km resolution.
  - `weather_code`: "a rain code at 14:00 reflects precipitation accumulated from 13:00 to 14:00. The rain may have stopped by 14:00."
- **Daily**: `temperature_2m_max/_mean/_min`, `apparent_temperature_max/_mean/_min`, `precipitation_sum`, `rain_sum`, `showers_sum`, `snowfall_sum`, `precipitation_hours`, `precipitation_probability_max/_mean/_min`, `weather_code` ("The most severe weather condition on a given day"), `sunrise`, `sunset`, `sunshine_duration`, `daylight_duration`, `wind_speed_10m_max`, `wind_gusts_10m_max`, `wind_direction_10m_dominant`, `shortwave_radiation_sum`, `et0_fao_evapotranspiration`, `uv_index_max`, `uv_index_clear_sky_max`.

### Response structure (https://open-meteo.com/en/docs)
- Top level: `latitude`, `longitude` (the "center of the weather grid-cell… might be a few kilometres away from the requested coordinate"), `elevation`, `generationtime_ms`, `utc_offset_seconds`, `timezone`, `timezone_abbreviation`.
- `current` plus `current_units`: one value per variable, plus `time` and `interval`. The interval is in seconds; 900 means precipitation is the total from the previous 15 minutes.
- `hourly`/`hourly_units` and `daily`/`daily_units`: parallel arrays keyed by variable, plus a `time` array.

### WMO weather codes (https://open-meteo.com/en/docs)
0 Clear sky; 1 Mainly clear; 2 Partly cloudy; 3 Overcast; 45 Fog; 48 Depositing rime fog; 51/53/55 Light/Moderate/Dense drizzle; 56/57 Light/Dense freezing drizzle; 61/63/65 Slight/Moderate/Heavy rain; 66/67 Light/Heavy freezing rain; 71/73/75 Slight/Moderate/Heavy snowfall; 77 Snow grains; 80/81/82 Slight/Moderate/Violent rain showers; 85/86 Slight/Heavy snow showers; 95 Thunderstorm; 96 Thunderstorm with slight hail; 97 Heavy thunderstorm; 99 Thunderstorm with heavy hail.
- "Codes 96 and 99 are only reported by models with an explicit hail forecast, such as DWD ICON or UKMO." Other models report 95 and 97.
- "The API only returns numeric weather codes. To display descriptions, map the codes on the client." The page provides a copyable JSON mapping.

### Errors (https://open-meteo.com/en/docs, https://open-meteo.com/en/docs/geocoding-api)
- "In case an error occurs, for example a URL parameter is not correctly specified, a JSON error object is returned with a HTTP 400 status code": `{"error": true, "reason": "..."}`. The Geocoding API uses the same format.
- The docs do not cover 429 responses or their body. The live response does expose `retry-after` among CORS headers (see below).

### Data update frequency (https://open-meteo.com/en/docs, "Data Sources")
- Forecasts from several models are stitched into one timeseries "Each time a model run is ingested". By default, `best_match` adds high-resolution regional models on top of global ICON, GFS and IFS.
- For North America, `best_match` adds NOAA RRFS with 15-minute data. Update frequencies by model:
  - GFS & RRFS (NOAA): every hour
  - ICON (DWD): every 1–6 hours
  - IFS/AIFS (ECMWF): every 6 hours
  - GEM (Canada): every 6 hours
- Current conditions use 15-minute model data. The live `current.interval` was 900.

### Free-tier limits (https://open-meteo.com/en/terms, https://open-meteo.com/en/pricing)
- "Less than 10'000 API calls per day, 5'000 per hour and 600 per minute." The pricing table adds "300.000 calls / month" for the free tier.
- "Rate limits are applied by IP addresses and application. If you are using providers like Vercel, Netlify, Render, or Google Sheets you might be rate-limited earlier then expected. Consider using Cloudflare Workers, as we apply limits per Cloudflare user." (terms)
- Call counting (pricing FAQ): "Requests for data covering more than 10 weather variables or extending over a period of more than 2 weeks for a single location are considered multiple API calls." Counts are fractional, e.g. "2 weeks of data with 15 weather variables will be calculated as 1.5 API calls".
- Paid plans (pricing): Standard has 1M calls/month and Professional 5M/month, both with unlimited minute, hour and day limits. Enterprise is above 50M. Historical, climate and ensemble APIs need Professional or higher. The free tier has no uptime guarantee. Paid plans target 99.9% uptime.

## Live API verification

All calls were made with `curl` from this container on 2026-12-14. Responses are real and trimmed only where marked.

### 1. Miami Beach current conditions and 3-day forecast (success)
Time of call: `2026-12-14T02:49:36Z` (response `Date: Mon, 14 Dec 2026 02:49:36 GMT`)
```
GET https://api.open-meteo.com/v1/forecast?latitude=25.7907&longitude=-80.1300&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset,uv_index_max&timezone=America/New_York&forecast_days=3&temperature_unit=fahrenheit&wind_speed_unit=mph
```
HTTP 200 in 0.146 s. Relevant headers:
```
Content-Type: application/json; charset=utf-8
X-RateLimit-Cost: 1.6
X-RateLimit-Limit: 600.0
X-RateLimit-Remaining: 598.4
X-RateLimit-Reset: 1797216602
X-RateLimit-Window: 60
```
Body (compacted; arrays shown in full):
```json
{"latitude":25.814812,"longitude":-80.12985,"generationtime_ms":0.8997917175292969,
 "utc_offset_seconds":-18000,"timezone":"America/New_York","timezone_abbreviation":"GMT-5","elevation":6.0,
 "current_units":{"time":"iso8601","interval":"seconds","temperature_2m":"°F","apparent_temperature":"°F",
   "relative_humidity_2m":"%","precipitation":"mm","weather_code":"wmo code","wind_speed_10m":"mp/h",
   "wind_gusts_10m":"mp/h","is_day":""},
 "current":{"time":"2026-12-13T21:45","interval":900,"temperature_2m":76.6,"apparent_temperature":77.6,
   "relative_humidity_2m":86,"precipitation":0.0,"weather_code":3,"wind_speed_10m":19.2,"wind_gusts_10m":31.1,"is_day":0},
 "daily_units":{"time":"iso8601","weather_code":"wmo code","temperature_2m_max":"°F","temperature_2m_min":"°F",
   "precipitation_probability_max":"%","wind_speed_10m_max":"mp/h","sunrise":"iso8601","sunset":"iso8601","uv_index_max":""},
 "daily":{"time":["2026-12-13","2026-12-14","2026-12-15"],"weather_code":[3,3,80],
   "temperature_2m_max":[80.4,80.8,79.7],"temperature_2m_min":[73.6,76.2,66.7],
   "precipitation_probability_max":[21,26,92],"wind_speed_10m_max":[22.6,22.6,20.3],
   "sunrise":["2026-12-13T06:58","2026-12-14T06:58","2026-12-15T06:59"],
   "sunset":["2026-12-13T17:31","2026-12-14T17:31","2026-12-15T17:31"],"uv_index_max":[4.9,4.7,2.45]}}
```
Observations:
- The returned grid cell (25.814812, -80.12985) is about 2.7 km north of the requested point. This matches the docs.
- `daily.time[0]` is the local date in the requested timezone (2026-12-13 local, while UTC was already 12-14).
- The wind unit string is `"mp/h"`, not `"mph"`. Precipitation stayed in `"mm"` because `precipitation_unit` was not sent.
- `is_day` has an empty unit string. Times are local and carry no offset; `utc_offset_seconds` is the offset to apply.
- `X-RateLimit-Cost: 1.6` comes from 16 variables: 8 current plus 8 daily. This matches the "more than 10 weather variables" rule. Inference: the cost seems to scale as variables/10, so trimming the variable list cuts quota use.

### 2. Invalid latitude (error)
Time of call: `2026-12-14T02:49:41Z`
```
GET https://api.open-meteo.com/v1/forecast?latitude=999&longitude=-80.13&current=temperature_2m
```
HTTP 400, `X-RateLimit-Cost: 1.0`. This shows that invalid requests also count against the quota.
```json
{"reason":"Latitude must be in range of -90 to 90°. Given: 999.0.","error":true}
```

### 3. Misspelled variable (error)
Time of call: `2026-12-14T02:49:41Z`
```
GET https://api.open-meteo.com/v1/forecast?latitude=25.7907&longitude=-80.13&current=tempeture_2m
```
HTTP 400:
```json
{"error":true,"reason":"Invalid value: Cannot initialize SurfacePressureAndHeightVariable<VariableAndPreviousDay, VariableOrSpread<ForecastPressureVariable>, ForecastHeightVariable> from invalid String value tempeture_2m"}
```

### 4. forecast_days out of range (error)
Time of call: `2026-12-14T02:49:42Z`. URL: `...&forecast_days=17&daily=weather_code&timezone=auto`. HTTP 400:
```json
{"error":true,"reason":"Forecast days is invalid. Allowed range 0 to 16. Given 17."}
```

### 5. timezone=auto (success)
Time of call: `2026-12-14T02:49:42Z`
```
GET https://api.open-meteo.com/v1/forecast?latitude=25.7907&longitude=-80.13&current=temperature_2m,weather_code&timezone=auto
```
HTTP 200. `auto` resolved to `"timezone":"America/New_York"` with `utc_offset_seconds:-18000`. The default unit was `"°C"` and `temperature_2m` was 24.8, consistent with 76.6 °F. `generationtime_ms` was 438.5 on this call and 0.9 on call 1. Inference: server-side latency varies and is sometimes much higher.

### 6. Geocoding (success)
Time of call: `2026-12-14T02:49:43Z`
```
GET https://geocoding-api.open-meteo.com/v1/search?name=Miami%20Beach&count=2&countryCode=US
```
HTTP 200, trimmed to the first result:
```json
{"results":[{"id":4164143,"name":"Miami Beach","latitude":25.79065,"longitude":-80.13005,"elevation":1.0,
 "feature_code":"PPL","country_code":"US","timezone":"America/New_York","population":92312,
 "postcodes":["33109","33119","33139","33140","33141","33239"],"country":"United States",
 "admin1":"Florida","admin2":"Miami-Dade County"}, {"…second result: Miami Beach, Maryland…"}],
 "generationtime_ms":0.21409988}
```

### 7. CORS headers
Request with `Origin: https://example.com` returned:
- `access-control-allow-origin: *`
- `access-control-allow-methods: GET, POST, OPTIONS`
- `access-control-expose-headers: x-ratelimit-cost, x-ratelimit-limit, x-ratelimit-remaining, x-ratelimit-reset, x-ratelimit-window, retry-after`

The response had no `Cache-Control` or `Expires` header.

## Technical limitations

- **Shared-IP rate limiting on Netlify.** Limits apply "by IP addresses and application". The terms name Netlify as a provider where "you might be rate-limited earlier then expected" (https://open-meteo.com/en/terms). Netlify Functions share outbound IPs with other tenants, so HotelSync could hit 429s it did not cause.
- **Limits**: 600/min, 5,000/hour, 10,000/day and 300,000/month on the free tier. Calls with more than 10 variables cost more than 1 (live: 1.6). Requests that fail with 400 still cost 1.0 (live).
- **No uptime guarantee** on the free tier (https://open-meteo.com/en/pricing). The API can be slow or unavailable.
- **Grid-cell location.** Data comes for the nearest suitable grid cell, which can be a few km away. For coastal hotels the default `cell_selection=land` matters (https://open-meteo.com/en/docs).
- **Timezone and DST.** The offset is fixed at request time, and DST changes inside the range are ignored. For DST-correct handling, use `timeformat=unixtime` and convert locally (https://open-meteo.com/en/docs). Timestamps have no offset suffix.
- **`daily` requires `timezone`** (docs). Without it, day boundaries are GMT.
- **Precipitation semantics.** Current and hourly precipitation and `weather_code` refer to the preceding interval. Probability exists only hourly and daily, not under `current` in our test.
- **Codes only.** The API returns numeric WMO codes, so HotelSync must map them to text and icons. Codes 96 and 99 appear only with hail-capable models; other models report 95 and 97.
- **Error bodies.** Messages in `reason` can leak internal type names (call 3). Log them, but do not show them to guests or the Concierge as-is.
- **Unknown 429 format.** The docs do not show a 429 response. Inference: expect a `retry-after` header (it is exposed in CORS) and a JSON `{error, reason}` body, but this was not verified.
- **Unit labels** use the API's own strings (`"mp/h"`, `"°F"`, `""`), so do not show them to users verbatim.

## Licensing, attribution and commercial use

- **Free API is non-commercial only.** "You may only use the free API services for non-commercial purposes." Commercial examples include "Websites or apps that have subscriptions or display advertisements" and "Commercial products or promotional activities" (https://open-meteo.com/en/terms).
  - Inference: HotelSync is a commercial hotel PMS, and any SaaS subscription or paid use makes it a commercial product. Production use therefore needs a paid plan (Standard or higher) on `customer-api.open-meteo.com` with `apikey`. The free API is fine for development and prototyping: "Use the free tier for evaluation and prototyping" (https://open-meteo.com/en/pricing).
- **Data licence: CC BY 4.0.** This applies to free and paid use alike. "The data obtained through the API is provided under the terms of the CC-BY 4.0 licence" (terms); attribution "is a requirement under this licence" (pricing FAQ).
- **Required attribution** (https://open-meteo.com/en/licence): "You must give appropriate credit, provide a link to the licence, and indicate if changes were made… You must include a link next to any location Open-Meteo data are displayed", for example:
  ```html
  <a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>
  ```
  Inference: put this link on every weather widget, including the Concierge chat when it states weather. Also link the CC BY 4.0 licence, e.g. from an attributions or about page, and note any changes such as rounding or unit conversion.
- Some upstream sources carry other licences, e.g. UK Met Office is CC-BY-SA and NOAA, JMA and Météo-France have their own (https://open-meteo.com/en/licence). Geocoding data is "based on GeoNames" (https://open-meteo.com/en/docs/geocoding-api).
- **Server code** is AGPLv3. Self-hosting is possible: "For workloads in the billions, self-hosting the open-source server is the practical path" (pricing).
- **Abuse policy**: "We reserve the right to block applications and IP addresses that misuse our service without prior notice." (terms)
- **Privacy**: free API logs "may contain sensitive information such as geographical coordinates" and are deleted after 90 days (terms). Inference: only hotel coordinates are sent, never guest data, so the privacy risk is low.
- **Governing law** is Switzerland. The operator is OpenMeteo GmbH (terms).
- The third-party directory at https://mcp-api.netlify.app/ lists Open-Meteo under "Weather & Science" as "Free", no key, "Free for non-commercial use, no key". It is a top pick, with docs link https://open-meteo.com/en/docs. It also advises keeping keys in server functions such as Netlify Functions. It is secondary to the official terms.

## Architecture implications for HotelSync

- **Property coordinates.** The `Property` model has a `timezone` field (validated tz name, e.g. `backend/app/schemas/common.py`) but no latitude or longitude, from a grep of `backend/app`.
  - Add `latitude` and `longitude` (decimal, nullable) to properties.
  - Fill them through the Geocoding API (`/v1/search`, with `countryCode`) during property setup, and let an admin confirm the pin. Geocoding returns `timezone` too, which can pre-fill or cross-check the property timezone.
- **Server-side fetch only.** CORS allows browser calls (`access-control-allow-origin: *`). Even so, fetch on the server, in a Netlify Function (e.g. `weather`), or in the FastAPI backend if that is where Concierge tools run, for these reasons:
  - The commercial `apikey` must never reach the browser.
  - It allows a shared cache across users and properties, which matters under shared-IP limits.
  - The Concierge agent's tool gets the same normalized data.
- **Cache.** Key: `round(lat,2)|round(lon,2)|tempUnit|windUnit|precipUnit|variableSet|forecastDays`. Inference: two decimals is about 1.1 km, below grid resolution, so rounding loses nothing.
  - TTL about 15 minutes for current conditions, which matches the 900 s `interval`, and 30–60 minutes for daily.
  - Store in a shared store such as the DB or Netlify Blobs, not only in function memory, because cold starts clear in-memory caches.
  - Serve stale data with a "last updated" timestamp if the upstream fails.
- **Timeouts and retries.** Use a client timeout of about 3–5 s; live calls took 0.15 s, but `generationtime_ms` reached 438 ms.
  - Make at most one retry, and only on network errors or 5xx. Never retry 400s.
  - On 429, honour `retry-after` and serve cached data.
  - Fail soft: the PMS UI and Concierge must keep working without weather.
- **Timezone.** Pass the property's tz name, not `auto`, so day boundaries match the PMS business date (`provisioning.py` uses `ZoneInfo(prop.timezone)`). Convert to the user's display format on the server.
- **Units.** Pick units per property locale: °F/mph/inch for US properties, °C/km/h/mm elsewhere. Remember to send `precipitation_unit` too. Alternatively, store metric and convert on the server.
- **Concierge tool contract.** Return a compact normalized JSON with:
  - current temp and feels-like, condition text from the WMO map, wind and gusts, humidity, is_day
  - 3-day daily summary with sunrise and sunset
  - `source: "Open-Meteo.com (CC BY 4.0)"` and `fetched_at`

  Inference: keeping the variable count at 10 or under per request keeps the cost at 1 call.

## Recommended implementation

1. **Migration**: add `latitude NUMERIC(8,5)` and `longitude NUMERIC(8,5)` to `properties`. Add an admin "Locate property" action that calls Geocoding (`name`, `countryCode`, `count=5`) and lets the user pick a result.
2. **Weather service** (server-side, in a Netlify Function or a FastAPI service module):
   - Build the URL from `WEATHER_BASE_URL`: default `https://api.open-meteo.com`, production `https://customer-api.open-meteo.com`. Add `apikey` only when `OPEN_METEO_API_KEY` is set.
   - Default request: `current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day`, `daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max`, `timezone=<property tz>`, `forecast_days=3`, plus unit parameters.
   - Inference: this is 15 variables, about 1.5 calls. Split current and daily into separately cached requests if quota matters.
   - Use a fetch timeout (AbortController, about 4 s) and parse `{error, reason}` on 400.
   - Record `X-RateLimit-*` headers in logs and metrics.
3. **Cache** as described above, with a shared store, TTLs of 15 and 60 minutes, and stale-while-error.
4. **WMO code map**: a constant copied from the docs JSON, plus day and night icon variants keyed by `is_day`.
5. **UI**: a dashboard weather card showing the "Weather data by Open-Meteo.com" link next to the data, plus a "Last updated" time.
6. **Concierge tool** `get_property_weather(property_id)` reading from the same service and cache. Its system prompt tells the agent to attribute Open-Meteo when quoting weather and not to invent forecasts beyond the 16-day horizon.
7. **Tests**:
   - Unit-test URL building, unit handling and the WMO map.
   - Contract-test against recorded fixtures (the live bodies above).
   - Run one optional live smoke test that does not run in CI by default.

## Open questions and decisions

- **Commercial plan.** Who approves the subscription? Inference: Standard, with 1M calls a month, is far more than enough for HotelSync. Decide whether development uses the free API and production the customer API.
- **Where the code runs.** A Netlify Function, or the existing FastAPI backend, which the Concierge may already use? The rate-limit guidance applies to both if they run on shared hosting.
- **Units policy.** Choose units per property, per user preference, or metric stored with conversion on display.
- **Cache store.** Options are the Postgres table, Netlify Blobs, or another store.
- **Daylight saving.** Is the fixed-offset behaviour acceptable, or should HotelSync use `timeformat=unixtime` and convert locally? It only matters for multi-day ranges that cross a DST change.
- **Alerts.** Do we also want severe-weather alerts? Open-Meteo's forecast API does not provide official alerts. Inference: NWS for the US would be a separate integration.
- **Attribution placement.** Decide placement in the Concierge chat UI and in any emails or PDFs that include weather.

## Research blockers

- WebFetch did not work. All pages were fetched with `curl` and a local HTML-to-text script. The open-meteo.com pages rendered enough server-side text, and the interactive previews ("Loading…") were not needed.
- The docs do not show a 429 or rate-limit response, and none was triggered on purpose, to avoid hammering the service. The exact 429 body is still unverified.
- The "model updates documentation" linked from the docs page was not fetched. Update frequencies above come from the docs page's Data Sources table only.
- The commercial endpoint `customer-api.open-meteo.com` was not called, because there is no API key. Its behaviour is documented only (https://open-meteo.com/en/pricing).
- The pricing page text did not include plan prices in the extracted text. They may be rendered client-side or by Stripe. Monthly prices are still unknown.
- https://mcp-api.netlify.app/ is a third-party directory, not an official Open-Meteo source. Its card was read from its `data/apis.json` file.
