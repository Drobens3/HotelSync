# Frontend build on Netlify (Vite SPA)

**Official source(s):**
- https://docs.netlify.com/build/frameworks/framework-setup-guides/vite.md
- https://docs.netlify.com/build/frameworks/use-environment-variables-with-frameworks.md

**Date retrieved:** 2026-12-14  
**Prepared for:** Alex (`full-stack-engineer`)

## Relevant technical information

- Vite builds to `dist`; client-exposed env vars must use the framework prefix (`VITE_`) and are public.
- SPA routing needs a `/* → /index.html 200` fallback.

## Implementation guidance for HotelSync

- Only SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY may be exposed to the client.

## Known limitations

- Framework choice (Vite vs keeping Next.js) is ADR-002, pending architect interview.
