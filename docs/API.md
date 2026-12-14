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
  - `netlify/tests/functions/me.test.ts`: getClaims is mocked.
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
- **Source:** `netlify/functions/weather.mts`, `netlify/lib/openMeteo.ts`. The UI is `src/components/WeatherCard.tsx` and `src/lib/weather.ts`. The Vite dev server does not run Functions, so the card shows "Weather service unavailable" there. For the full stack locally use `scripts/dev-functions.mjs` (see [DEMONSTRATION_CHECKLIST.md](DEMONSTRATION_CHECKLIST.md#running-the-demo-locally)); `netlify dev` cannot run in this sandbox.
- **Tests:**
  - MOCKED: `netlify/lib/openMeteo.test.ts`, `netlify/tests/functions/weather.test.ts`, `src/components/WeatherCard.test.tsx`. Fetch and Supabase are fakes.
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

## Development Agent Console

These endpoints serve Team A, the development agents, and only the platform super_admin can call them. Design, environment variables and cost are in [AGENT_CONSOLE.md](AGENT_CONSOLE.md).

**Common rules for every endpoint below:**
- **Auth:** `Authorization: Bearer <Supabase access token>`.
- **Authorization:** `profiles.platform_role` is re-read from the database on every request.
- **Responses:** all are `no-store`. Errors use the standard `{ error: { code, message } }` shape.
- **Errors common to all endpoints:**
  - `401 unauthorized`
  - `403 forbidden`: the caller is not the super_admin.
  - `405 method_not_allowed`
  - `500 internal_error`
- **Source:** `netlify/functions/dev-*.mts` → `netlify/lib/devConsole/handlers.ts`.

### `GET /api/dev-agents`
- **Returns `200`:** `{ agents: [{ id, name, title, description, model_alias, model, skills, body_sha256, knowledge_truncated }], config: { ai_configured, github_configured, github_target: {owner, repo, branch} | null, deploy_status_configured, budget_cents, spent_today_micro_usd, budget_micro_usd } }`.
- The response contains no prompts, no knowledge text and no secrets.

### `POST /api/dev-agents/chat`
- **Body:** `{ agent_id, conversation_id?, message (1–8000 chars) }`.
- **What it does:** makes one Claude Messages API call.
  - Model: the agent's alias mapped per ADR-005.
  - `max_tokens` 2000, aborted after 50 s.
  - Single tool: `propose_code_change` (strict), with `tool_choice: auto`.
- **Returns `200`:** `{ conversation_id, agent_id, model, reply, stop_reason, proposal: {id, title, summary, proposal_sha256, expires_at, status:"pending", base_commit_sha, files:[{path, action, bytes}]} | null, proposal_rejected: {reasons[]} | null, usage: {input_tokens, output_tokens, cost_micro_usd}, budget: {spent_micro_usd, budget_micro_usd} }`.
- **Errors:**
  - `400 invalid_agent | invalid_message | invalid_conversation | invalid_json`
  - `404 conversation_not_found`
  - `413 payload_too_large`
  - `429 budget_exceeded`: checked **before** the call, so Claude is never called.
  - `503 ai_not_configured`: live AI is switched off (`AI_LIVE_ENABLED` is not `true`, the default), or `ANTHROPIC_API_KEY` / `AI_USAGE_SIGNING_SECRET` is missing. The message says which.
  - `429 ai_rate_limited`
  - `503 ai_unavailable`
  - `504 ai_timeout`
  - `502 ai_auth_failed | ai_unreachable | ai_request_rejected | ai_bad_response`

### `GET /api/dev-agents/proposals`
- **Returns `200`:** `{ proposals: [...] }`, the 25 most recent proposals, without file contents.

### `GET /api/dev-agents/proposals/:id`
- **Returns `200`:** `{ proposal, files: [{path, action, base_sha, bytes, base_available, diff}], validation: {ok, problems[]} }`.
- `diff` is a unified diff computed on the server against the file at `base_commit_sha` (GitHub Contents API). For `create`, the diff is against `/dev/null`.
- **Errors:** `400 invalid_id`, `404 not_found`.

### `POST /api/dev-agents/proposals/:id/approve`
- **Body:** `{ sha256 }`, the full 64-hex proposal hash.
- **What it does, in order:**
  1. Checks that GitHub is configured. If it is not, the approval is **not** consumed.
  2. Re-validates the stored payload (allow-list, secrets, canonical form).
  3. Calls the atomic single-use `approve_proposal` RPC.
  4. Makes exactly one Git Data API commit with `force:false`.
- **Returns `200`:** `{ id, status:"committed", commit_sha, commit_url, branch, parent_sha, deploy: {state:"unverified"|"pending_verification", verified:false, message} }`.
- **Errors:**
  - `400 invalid_sha256`
  - `404 not_found`
  - `409 hash_mismatch | not_pending | not_committable | proposal_corrupt | stale`
  - `410 expired`
  - `422 proposal_invalid`
  - `502 github_error`: the proposal is marked `failed` and nothing reaches the branch.
  - `503 github_not_configured`

### `POST /api/dev-agents/proposals/:id/reject`
- **What it does:** final rejection. Only a `pending` proposal can be rejected.
- **Returns `200`:** `{ id, status:"rejected" }`.
- **Errors:** `404 not_found`, `409 not_pending`.

### `GET /api/dev-agents/proposals/:id/deploy`
- **Returns `200`:** `{ state, verified, message, deploy_url }`.
- **When it is verified:** only when `NETLIFY_API_TOKEN` and `NETLIFY_SITE_ID` are set. The state comes from the deploy whose `commit_ref` equals the commit, and is `not_found_yet` if Netlify has none yet.
- **Otherwise:** `state:"unverified"`, `verified:false`.
- **Errors:** `409 not_committed`.

### Console RPCs (migration `20261216000001`)
All of these are super_admin only, are `security invoker` wrappers around `private` definer functions, and write an audit row.

| RPC | What it does |
|---|---|
| `create_dev_proposal(p_conversation_id, p_canonical)` | Postgres computes the SHA-256 over the exact canonical bytes and sets a 24 h expiry |
| `approve_proposal(p_id, p_sha256)` | Returns `{ok, reason?: not_found, not_pending, expired, hash_mismatch}` |
| `reject_proposal(p_id)` | Rejects a pending proposal |
| `record_proposal_outcome(p_id, p_status, …)` | Only from `approved`, and only once |
| `set_proposal_deploy_state(p_id, p_state, p_url)` | Stores the deploy state |
| `record_dev_ai_usage(...)` | Writes to `ai_usage` with `agent_kind='dev'` |

Clients have no INSERT or UPDATE privilege on `dev_change_proposals`.

## Hotel operations agents (Phase 5)

Every request needs `Authorization: Bearer <Supabase access token>`. The function reads the caller's role from `organization_members`, and every database call runs as that user under RLS. Errors use `{error:{code,message}}`.

| Method and path | Body / query | Result |
|---|---|---|
| `GET /api/hotel-agents?organization_id=` | — | `{role, ai_configured, ai_disabled_reason, budget_cents, spent_today_micro_usd, budget_exceeded, agents:[{id,name,title,personality,purpose,model,status,tools:[{name,kind,requires_approval,can_approve}]}], unavailable_agents:[{id,name,title,reason}]}`. Non-members get 404 |
| `POST /api/hotel-agents/chat` | `{organization_id, property_id, agent_id, message, conversation_id?, guest_message?}` | `{conversation_id, agent_id, reply, proposals, tool_calls, stop_reason, budget_stopped, usage}` |
| `GET /api/hotel-agents/proposals?organization_id=` | — | `{proposals:[{id,tool,args,args_sha256,summary,status,expires_at,…,can_approve}]}`. Expired proposals are reported as `expired` |
| `POST /api/hotel-agents/proposals/:id/approve` | `{sha256}`: the exact `args_sha256` shown | `{proposal, outcome}`. The action runs as the approver |
| `POST /api/hotel-agents/proposals/:id/reject` | `{}` | `{proposal, outcome:null}` |

**Chat errors:**
- `503 ai_not_configured`: live AI is switched off (the default), or the API key or the usage signing secret is missing. The message says which.
- `429 budget_exceeded`: also returned when the call's worst-case cost would cross the hotel's cap or the platform-wide hotel cap.
- `429 budget_exceeded`: the daily cap is reached.
- `403`: the role may not use this agent.
- `400 invalid_request`.

**Approval errors:** `409` for a wrong hash, a proposal that is no longer pending, or a replay. Expired proposals cannot be approved.

`guest_message` is stored and passed to Claude only as delimited untrusted data. It can never add tools.

**Tests:** `netlify/lib/hotelAgents/hotelAgents.test.ts` (mocked), `supabase/tests/31_hotel_agents.sql`, and `netlify/tests/live-hotel-agents.mts` (real local Supabase, mocked Claude).

## Phase 4 workflow RPCs

Reservation, check-in/out, folio and housekeeping RPCs (`search_availability`, `create_reservation`, `check_in`, `check_out`, `post_charge`, `record_payment`, `update_room_status`, …) are documented with their roles and errors in [DATABASE.md](DATABASE.md). They are `security invoker` wrappers, prices and totals are computed by the server, and every change writes an `audit_logs` row.
