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
| 4 | `GET /api/weather?property_id=` | Open-Meteo forecast, cached server-side |
| 4 | reservation / check-in / check-out / folio RPCs | Audited workflows, server-computed totals |
| 5 | `/api/hotel-agents/*` | Hotel operations agents (tenant-scoped tools, approvals) |
| 6 | `/api/dev-agents/*` | Development Agent Console (super_admin only) |
