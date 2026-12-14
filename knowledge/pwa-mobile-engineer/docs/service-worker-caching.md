# Service worker caching safety

**Official source(s):**
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching
- https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers

**Date retrieved:** 2026-12-14  
**Prepared for:** Pip (`pwa-mobile-engineer`)

## Relevant technical information

- The Cache API does not honor HTTP caching headers — entries persist until code deletes them.
- Lifecycle: register → install → activate → fetch; `clients.claim()`, `skipWaiting()`.
- Strategies: cache-first, network-first, stale-while-revalidate; offline fallback page for navigations.

## Implementation guidance for HotelSync

- Never cache /api, Functions, Supabase, non-GET or authenticated pages; version caches; clear on logout.

## Known limitations

- Safari may evict script-created storage after 7 days without interaction.
