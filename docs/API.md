# HotelSync API Reference (Phase 3)

HotelSync has two server-side surfaces. Both act **as the signed-in user**, so Postgres RLS always applies (ADR-011).

1. **Supabase Data API (PostgREST).** The SPA calls tables and RPCs directly with the publishable key and the user's JWT.
2. **Netlify Functions** under `/api/*`. These are for logic that must run on the server: Open-Meteo in Phase 4, Claude in Phases 5–6, GitHub in Phase 6.

All responses from the Functions are JSON with `Cache-Control: no-store`. Errors use the shape `{ "error": { "code": "<code>", "message": "<text>" } }`, and internal errors never include details.

## Netlify Functions

### `GET /api/health`
- **Auth:** none.
- **Returns `200`:** `{ "ok": true, "service": "hotelsync", "time": "<ISO timestamp>" }`. The response never contains configuration or secrets.
- **Errors:** `405 method_not_allowed` for any other method.
- **Source:** `netlify/functions/health.mts`

### `GET /api/me`
- **Auth:** `Authorization: Bearer <Supabase access token>`. The token is verified with `supabase.auth.getClaims()`. The anon (publishable) key is rejected as a bearer.
- **Returns `200`:**
  ```json
  { "user": { "id": "uuid", "email": "a@example.com" },
    "platform_role": "user | super_admin",
    "memberships": [ { "organization_id": "uuid", "organization_name": "…", "role": "owner | manager | front_desk | housekeeping | accountant | viewer" } ] }
  ```
- **Errors:**
  - `401 unauthorized`: the token is missing, malformed, tampered with or expired.
  - `405 method_not_allowed`
  - `500 config_error`: server environment variables are missing.
  - `500 internal_error`
- **Source:** `netlify/functions/me.mts`; the guard is `netlify/lib/auth.ts`.
- **Tests:**
  - `netlify/functions/me.test.ts`: getClaims is mocked.
  - `netlify/tests/live-me.mts`: runs live against the local stack.

### `GET /api/weather?property_id=<uuid>`
- **Auth:** `Authorization: Bearer <Supabase access token>` (same guard as `/api/me`). The property's `latitude`, `longitude`, `timezone` and `currency` are read **as the user**, so RLS decides access. A property the caller is not a member of returns the same `404` as one that does not exist.
- **Upstream:** Open-Meteo `GET https://api.open-meteo.com/v1/forecast` (server-side only; the browser never calls it).
  - `current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day`
  - `daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset`
  - `forecast_days=5`, `timezone=<property IANA zone>`, 8 s timeout.
  - Units: `USD` properties get `temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch`. All others get Celsius, km/h and mm.
- **Returns `200`** with `Cache-Control: private, max-age=300`:
  ```json
  { "property_id": "uuid",
    "location": { "latitude": 25.7907, "longitude": -80.13, "timezone": "America/New_York" },
    "units": { "system": "imperial", "temperature": "°F", "wind_speed": "mph", "precipitation": "in" },
    "current": { "time": "2026-12-14T04:30", "temperature": 76.6, "apparent_temperature": 77.6, "relative_humidity": 87,
                 "precipitation": 0, "weather_code": 3, "label": "Overcast", "icon": "cloudy", "wind_speed": 19.8, "is_day": false },
    "daily": [ { "date": "2026-12-14", "weather_code": 3, "label": "Overcast", "icon": "cloudy", "temperature_max": 80.9,
                 "temperature_min": 76.3, "precipitation_probability_max": 33, "sunrise": "2026-12-14T06:58", "sunset": "2026-12-14T17:31" } ],
    "attribution": { "text": "Weather data by Open-Meteo.com", "url": "https://open-meteo.com/", "license": "CC BY 4.0" },
    "fetched_at": "2026-12-14T09:30:54.737Z", "cached": false, "stale": false }
  ```
  - `current.time` and daily dates/times are local to the property and carry no UTC offset.
  - `label` and `icon` come from our WMO weather-code map (`netlify/lib/openMeteo.ts`). `icon` is one of `clear-day`, `clear-night`, `partly-cloudy-day`, `partly-cloudy-night`, `cloudy`, `fog`, `drizzle`, `rain`, `freezing-rain`, `snow`, `rain-showers`, `snow-showers`, `thunderstorm`, `unknown`.
  - `precipitation_probability_max` can be `null`.
  - `cached` is `true` when served from the in-memory cache. `stale` is `true` only when Open-Meteo failed and an older entry (at most 6 h old) was served. `fetched_at` is when the data was actually fetched.
- **Errors:**
  - `400 invalid_request`: `property_id` is missing or not a UUID.
  - `401 unauthorized`
  - `404 not_found`: the property does not exist or the caller cannot see it (RLS).
  - `405 method_not_allowed`
  - `422 no_coordinates`: the property has no latitude and longitude.
  - `502 upstream_error`: Open-Meteo timed out, was unreachable, rate-limited us, returned an error or returned an unexpected shape. The cause is logged server-side only. Weather is never fabricated.
  - `500 config_error | internal_error`
- **Caching:** in-memory per Function instance, keyed by `lat(2 dp), lon(2 dp) | timezone | units`, with a 15-minute TTL (up to 500 entries). Netlify can run several instances and recycles them, so the cache reduces upstream calls but does not guarantee a single call per 15 minutes. The browser may also reuse a response for 5 minutes (`max-age=300`, `private`).
- **Quota:** the request asks for 13 variables (7 current, 6 daily). Open-Meteo counts requests with more than 10 variables as more than one call (live header observed: `X-RateLimit-Cost: 1.6` for 16 variables; research doc). Free limits are per IP: fewer than 600 calls per minute, 5,000 per hour and 10,000 per day. Netlify Functions share outbound IPs, so a 429 is possible and surfaces as `502 upstream_error`. A stale entry is served instead when one exists.
- **Licensing and commercial use:**
  - The free endpoint is for **non-commercial use only** (https://open-meteo.com/en/terms). A commercial HotelSync launch needs a paid Open-Meteo plan. Set `OPEN_METEO_API_KEY` in the Netlify environment (never in code or `netlify.toml`). When it is set, the Function calls `https://customer-api.open-meteo.com/v1/forecast` with `apikey=`. Nothing else changes.
  - The data is CC BY 4.0 on both tiers. The UI must show "Weather data by Open-Meteo.com" linked to https://open-meteo.com/ next to the weather. `src/components/WeatherCard.tsx` does this, and the API returns the `attribution` object.
- **Source:** `netlify/functions/weather.mts`, `netlify/lib/openMeteo.ts`. The UI is `src/components/WeatherCard.tsx` and `src/lib/weather.ts`. The Vite dev server does not run Functions, so the card shows "Weather service unavailable" there. Use `netlify dev` for the full stack.
- **Tests:**
  - MOCKED: `netlify/lib/openMeteo.test.ts`, `netlify/functions/weather.test.ts`, `src/components/WeatherCard.test.tsx`. Fetch and Supabase are fakes.
  - LIVE (real Open-Meteo): `NODE_USE_ENV_PROXY=1 node --experimental-strip-types netlify/tests/live-weather.mts`. The variable is only needed behind a proxy.
  - LIVE end-to-end (local Supabase + real Open-Meteo): `NODE_USE_ENV_PROXY=1 node --experimental-strip-types --env-file=.env.local netlify/tests/live-weather-e2e.mts`.

## Supabase RPCs (PostgREST `POST /rest/v1/rpc/<name>`)

### `create_organization(p_org_name, p_property_name, p_timezone, p_currency, p_with_demo_data default false) → uuid`
- **What it does:** creates an organization with the caller as `owner`, plus its first property. When `p_with_demo_data` is true it also seeds the fictional HotelSync Grand Hotel: 150 rooms, guests and reservations, located in Miami Beach, in `America/New_York`, priced in USD.
- **Errors:** messages are fixed text, never a reflection of input.

  | Message | SQLSTATE |
  |---|---|
  | `authentication required` | 28000 |
  | `organization name must be 2-120 characters` | 22023 |
  | `property name must be 2-120 characters` | 22023 |
  | `invalid timezone` | 22023 |
  | `invalid currency (expected a 3-letter ISO 4217 code)` | 22023 |
  | `You have reached the maximum of 3 organizations per user` | P0001 |

### `get_dashboard(p_property_id, p_business_date) → jsonb`
- **Security:** a `security invoker` function, so RLS applies. It returns the JSON contract in [ARCHITECTURE.md §5](ARCHITECTURE.md).
- **Errors:** `property not found` (P0002) for unknown properties and for properties belonging to another tenant.

Table access rules (who may select, insert or update which columns) are in [DATABASE.md](DATABASE.md).

## Planned endpoints
| Phase | Endpoint | Purpose |
|---|---|---|
| 4 | reservation / check-in / check-out / folio RPCs | Audited workflows, server-computed totals |
| 5 | `/api/hotel-agents/*` | Hotel operations agents (tenant-scoped tools, approvals) |
| 6 | `/api/dev-agents/*` | Development Agent Console (super_admin only) |
