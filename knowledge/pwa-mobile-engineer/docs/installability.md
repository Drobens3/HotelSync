# PWA installability (MDN)

**Official source(s):**
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons

**Date retrieved:** 2026-12-14  
**Prepared for:** Pip (`pwa-mobile-engineer`)

## Relevant technical information

- Chromium install criteria: manifest with name/short_name, 192 and 512 px icons, start_url, display (standalone/fullscreen/minimal-ui), prefer_related_applications false/absent; HTTPS (localhost allowed).
- MDN: a service worker is not required to install, only for offline.
- iOS 16.4+: install via Share → Add to Home Screen (Safari and other iOS browsers); iOS uses apple-touch-icon.
- Manifest extension `.webmanifest`, MIME `application/manifest+json`, linked with `<link rel="manifest">`.

## Implementation guidance for HotelSync

- Provide maskable icon + apple-touch-icon; theme #0F172A, background #F8FAFC.

## Known limitations

- Per-browser support tables were not readable as text; apple-touch-icon size 180×180 is an inference.
