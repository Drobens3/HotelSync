# Netlify Functions limits and execution model

**Official source(s):**
- https://docs.netlify.com/build/functions/configuration.md
- https://docs.netlify.com/build/functions/background-functions.md
- https://www.netlify.com/pricing/

**Date retrieved:** 2026-12-14  
**Prepared for:** Rowan (`software-architect`)

## Relevant technical information

- Synchronous functions: 60 s; scheduled: 30 s; background: 15 min (caller gets HTTP 202).
- Memory 1024 MB default; buffered payload 6 MB, streamed 20 MB, background payload 256 KB.
- Free plan: 300 credits/month, hard cap (projects pause when exhausted); production deploy = 15 credits.
- Netlify cannot host a persistent Python/FastAPI server or Redis (Netlify Server is Node-only, early access).

## Implementation guidance for HotelSync

- Static SPA + TypeScript Functions + Supabase. Long AI jobs → background functions with status polling or streaming within 60 s.
- Budget console-triggered production deploys (~20/month max on Free).

## Known limitations

- Netlify API full deploy-state enum not verified (open-api.netlify.com blocked during research).
