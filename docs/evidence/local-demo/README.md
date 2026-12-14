# Local demonstration screenshots (automated captures)

**What these are:** real PNG screenshots taken by Playwright (Chromium, `deviceScaleFactor: 2`) of the **LOCAL** HotelSync stack
(built SPA + the real `netlify/functions/*.mts` code served by `scripts/dev-functions.mjs` on `127.0.0.1:8888` + local Supabase)
with **fictional demo data** and **live AI switched off** (no Claude key, `AI_LIVE_ENABLED` unset).
They are **not** the hosted Netlify site and **not** the owner's interview screenshots (`docs/INTERVIEWS.md`). Images are never edited.
The weather card shows real Open-Meteo data fetched server-side at capture time.

- Date: 2026-12-14
- Git commit the working tree was based on: `edf44a5` (`git rev-parse --short HEAD`; the working tree had uncommitted Phase 9 changes, including the demo spec itself)
- Capture command (needs the local Supabase stack + `.env.local`, see `docs/DEMONSTRATION_CHECKLIST.md`):

```bash
DEMO_SCREENSHOTS=1 npx playwright test -c playwright.demo.config.ts --trace off
```

Without `DEMO_SCREENSHOTS=1` the same suite runs and writes no files. The throw-away test users (`e2e+...@example.com`) and
the test super_admin exist only in the local database (the super_admin is demoted again after the run).

| File | Shows | Checklist item |
|---|---|---|
| `01-landing.png` | Public landing page | 8 (local stand-in) |
| `02-how-it-works.png` | How it works page | - |
| `03-resources.png` | Resources page | - |
| `04-dashboard-weather.png` | Signed-in dashboard: KPIs, room status, Open-Meteo weather card with "Weather data by Open-Meteo.com" (full page, so the sticky sidebar ends at the first viewport height) | 9 |
| `05-reservation-new.png` | New reservation after availability search (filled form, before create) | 10 |
| `06-reservation-created.png` | Reservation created and confirmed, room not yet assigned | 10 |
| `07-checked-in-folio.png` | After room assignment and check-in: folio with the room charge | 10 |
| `08-folio-card-number-refused.png` | Folio: a 16-digit card number in the payment reference is refused ("This looks like a card number...") | 10 / payments rule |
| `09-housekeeping-after-checkout.png` | Housekeeping board with the cleaning task created automatically by check-out | 11 |
| `10-hotel-agents-ai-off.png` | `/hotel-agents`: agent list and the "Live AI is switched off" notice; Send disabled; no Claude call | 12 (AI-off state only, no chat) |
| `11-non-admin-denied-agents.png` | A normal user who opened `/agents` was redirected to the dashboard; no "Dev Agents" nav entry. The URL bar is not part of the capture; the redirect and the API 403 are asserted by the test | 22 |
| `12-console-agent-list.png` | Super_admin: Development Agent Console with the agent list (15 agents, asserted by the test) and AI/GitHub "Not configured" state | 13 |
| `13-mobile-pixel7-dashboard.png` | Dashboard in Pixel 7 emulation (Chromium, 412 px wide viewport, scale 2) | mobile |

Not covered here (need keys or the hosted site): items 1-5, 8, 12 (real chat), 14-21.
No screenshot contains keys, tokens or `.env` values; the console screenshot names environment-variable *names* in its "not configured" notices, as the UI does.
