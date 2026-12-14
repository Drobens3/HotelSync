---
name: pwa-development
description: "Make HotelSync an installable PWA: manifest, icons, service worker with safe caching, offline fallback, offline indicator, update flow and iPhone/Android installation guidance."
---

# Skill: Pwa Development

**Skill name:** `pwa-development`
**Used by:** Pip (`pwa-mobile-engineer`)

## Purpose

Let staff install HotelSync on phones while never caching private hotel data.

## When to use it

- Editing the manifest, icons, service worker, offline page or caching headers.
- Testing installability.

## Required practices

1. `public/manifest.webmanifest` served as `application/manifest+json`: `name`, `short_name`, `id`, `start_url`, `scope`, `display: standalone`, `theme_color`, `background_color`, icons 192 + 512 (+ maskable) (see `docs/research/pwa.md`).
2. `<link rel="manifest">` on every page; `apple-touch-icon` for iOS.
3. Service worker caches only versioned static assets, public pages and `offline.html`; navigation falls back to `offline.html` when the network fails.
4. Never cache `/api/*`, `/.netlify/functions/*`, Supabase hosts, non-GET requests or authenticated page data — the Cache API ignores `Cache-Control`, so exclusions must be in SW code.
5. Version caches by build ID; delete old caches on `activate`; register with `updateViaCache: 'none'`; prompt users to update.
6. Clear caches on logout; show an offline banner; disable mutating actions offline.

## Implementation guidelines

- iPhone: Safari → Share → Add to Home Screen. Android: Chrome → Install app / Add to Home screen.
- Test with Playwright in Chromium (`serviceWorkers: 'allow'`, `context.setOffline(true)`).

## Security considerations

- No tokens, guest records, folios or AI conversations in Cache Storage.
- Service worker scope limited to the app origin.

## Validation checklist

- [ ] Manifest valid + required members.
- [ ] SW registered.
- [ ] Offline navigation shows offline page.
- [ ] API responses not in cache (test).
- [ ] Mobile layout passes.

## Relevant examples

- `knowledge/pwa-mobile-engineer/examples/01-manifest-validation/` (executed).
- `knowledge/pwa-mobile-engineer/examples/02-service-worker-offline/` (executed in Chromium).
