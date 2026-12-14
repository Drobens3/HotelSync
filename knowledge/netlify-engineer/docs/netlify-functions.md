# Netlify Functions syntax and limits

**Official source(s):**
- https://docs.netlify.com/build/functions/get-started.md
- https://docs.netlify.com/build/functions/configuration.md
- https://docs.netlify.com/build/functions/background-functions.md

**Date retrieved:** 2026-12-14  
**Prepared for:** Finn (`netlify-engineer`)

## Relevant technical information

- `export default async (req: Request, context: Context) => Response` + `export const config: Config = { path: '/api/x' }`; files in `netlify/functions`, `.mts` recommended.
- Limits: 60 s sync, 30 s scheduled, 15 min background; 6 MB buffered / 20 MB streamed payload.
- Background functions via `background: true` (or legacy `-background` suffix); retried on failure.

## Implementation guidance for HotelSync

- Thin handlers + shared domain modules; JSON errors; `cache-control: no-store` on private responses.

## Known limitations

- Default region us-east (cmh); other regions need Pro.
