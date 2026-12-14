# Interview 04: Pip (PWA and Mobile Engineer)

- **Interviewee:** Pip (`pwa-mobile-engineer`)
- **Question (verbatim):** "@agent-pwa-mobile-engineer Explain exactly how HotelSync will become installable on iPhone and Android. Describe the manifest, service worker, offline fallback, caching strategy, and how sensitive hotel data will be protected."
- **Date:** 2026-12-14
- **Context:** Conducted in the Claude Code build session at the owner's request

---

Nothing described below is built yet. The PWA is Phase 7, so this is the plan. Sources are `docs/research/pwa.md` (MDN pages fetched 2026-12-14), my knowledge folder, and `docs/ARCHITECTURE.md`. The research note was written against the Next.js prototype. HotelSync is now a Vite SPA, so I adapt it here: static files go in `public/`, and built assets live under `/assets/*`, not `/_next/static/*`.

## 1. What makes it installable

Installability comes from the manifest, HTTPS (Netlify provides it) and icons. MDN does not list a service worker as an install requirement. We still ship one, for the offline page.

**Android.** Chrome (with Google Play services) and Samsung Internet install the app as a WebAPK from the browser menu ("Install app"). Other Android browsers only add a browser-badged shortcut.

**iPhone.** There is no install prompt. The user taps Share, then "Add to Home Screen". On iOS 16.4 and later this works from Safari, Chrome, Edge and Firefox. On iOS 16.3 and earlier only Safari can do it. iOS reads `apple-touch-icon`, not the manifest icons. The app will show a one-time dismissible hint ("Share, then Add to Home Screen"). The hint appears only on iOS and only when the app is not already in standalone mode.

**Chromium install button.** An in-app Install button will use `beforeinstallprompt` as the fallback, with feature detection. It will hide on `appinstalled`. I could not verify browser support for the newer `<install>` element, because MDN's compatibility tables did not render when fetched.

## 2. Manifest

`public/manifest.webmanifest` is linked from `index.html` with `<link rel="manifest">`. Netlify must serve it as `application/manifest+json`; that is a header rule for Finn in `netlify.toml`.

| Member | Value | Why |
|---|---|---|
| `id` | `/` | Stable app identity |
| `name`, `short_name` | HotelSync | Required by Chromium |
| `start_url` | `/dashboard` | Opens the app. Signed-out users go through the existing login redirect. No user or hotel ID goes in the URL, for privacy. |
| `scope` | `/` | |
| `display` | `standalone` | |
| `theme_color`, `background_color` | `#0F172A`, `#F8FAFC` | From my knowledge notes. Final values come from Sable's design tokens. |
| `prefer_related_applications` | `false` | Chromium requirement |
| `icons` | 192 and 512 PNG ("any"), plus 192 and 512 maskable | Chromium needs 192 and 512 |

- Maskable icons keep the logo inside the central 80% circle, on an opaque background.
- `apple-touch-icon` will be an opaque 180x180 PNG. The 180 size is my inference; I did not read Apple's documentation.
- The icon artwork is an open question (who supplies the 1024px source?).

## 3. Service worker (`public/sw.js`, hand-written, about 100 lines)

I prefer hand-written to Workbox or Serwist because it is easier to audit against the "never cache private data" rule.

- **Registration:** production only, after `load`, as `register('/sw.js', { scope: '/', updateViaCache: 'none' })`. `sw.js` is served with `Cache-Control: no-cache`.
- **Versioned caches:** the name is `hotelsync-static-<BUILD_ID>`.
- **Install:** precaches a tiny list (`/offline.html`, icons, manifest) so install cannot fail on a large list.
- **Activate:** deletes every cache that is not the current one.
- **Updates:** no automatic `skipWaiting()`. An "Update available, reload" prompt tells the waiting worker to activate, and the page reloads on `controllerchange`. This avoids a page from the old build getting new assets mid-session.

## 4. Caching strategy

The fetch handler ignores everything except same-origin GET requests. For anything else it does not call `respondWith`, so the request goes straight to the network.

| Request | Strategy | Cached? |
|---|---|---|
| `/api/*`, `/.netlify/functions/*`, Supabase and any cross-origin host, any non-GET | Pass-through | Never |
| Navigations (all app routes) | Network-first, on failure `offline.html` | The app's own responses are not stored |
| `/assets/*` (content-hashed), icons, manifest, fonts | Cache-first | Yes |
| Public pages (`/`, `/privacy`, `/terms`) | Network-first, then cache, then `offline.html` | Yes, public only |

Responses are cached only when `ok` is true and the type is `basic`. As a second guard, requests with an `Authorization` header and responses marked `private` or `no-store` are skipped.

**Why the rules are in code:** the Cache API ignores `Cache-Control` headers (MDN). `no-store` on `/api/*` therefore does not stop a worker from storing a response. Only worker code that never calls `cache.put` does. This is my inference from MDN, and it is why the example in `knowledge/pwa-mobile-engineer/examples/02-service-worker-offline/` asserts that no `/api/` key exists in Cache Storage.

**Open decision:** `index.html` of a Vite SPA is a static shell with no guest data. We could precache it so the app frame opens offline. I recommend network-first with `offline.html` instead, because it is simpler to reason about and matches the project skill. Owner and Rowan can overrule this.

## 5. Offline fallback and honesty

- A failed navigation shows `offline.html`, a static page that says you are offline and have no hotel data.
- Inside the running app, a visible banner reacts to `online` and `offline` events and to failed fetches.
- **No fake offline transactions.** Check-ins, payments, folio postings and room-status changes are disabled while offline, with a clear message. Nothing is queued, and no success is ever shown for something that did not reach the server. Background Sync is out of scope for financial or guest writes.
- Safari can evict script-created storage after 7 days without use. The worker must work with an empty cache and fall back to the network.

## 6. Protecting sensitive hotel data

1. **Never in Cache Storage:** API and Supabase responses, tokens, guests, reservations, folios, payments and AI conversations. Only public, versioned static files go in.
2. **Logout sweep:** the logout handler deletes every cache except the current static one. This is defence in depth for shared front-desk devices.
3. **Scope:** the worker covers only our own origin and never intercepts `/api/*` or Functions calls.
4. **Server side stays authoritative:** RLS and the Functions' JWT checks protect data. Caching is never a security control. Functions send `Cache-Control: no-store`, which protects the browser HTTP cache but not Cache Storage.
5. **XSS:** any same-origin script can read Cache Storage, so we cache nothing private. A CSP with `worker-src 'self'` is recommended; Finn and Vera decide.
6. **Tokens:** I believe supabase-js keeps the session in browser storage outside the Cache API. I have not checked this against the repo code, and it is Sage's area.
7. **Payments:** no card numbers or CVV are stored anywhere.

## 7. How it will be tested (Phase 7)

Playwright in Chromium with `serviceWorkers: 'allow'`, Pixel 7 and iPhone 13 emulation:

- the manifest returns 200 with the correct content type;
- the worker registers;
- offline navigation shows `offline.html`;
- no `/api/` or Supabase keys are in `caches` after a signed-in session;
- caches are cleared on logout;
- an old cache is deleted after an update.

**Limits:** WebKit is not installed here, so iPhone checks run in Chromium and are labelled that way. Real-device install on iOS and Android will be documented as manual steps for Echo. Until someone runs them, they are not verified.

## Uncertainty

Browser support for `<install>`, the Apple icon size, and actual Netlify header behaviour are not verified. Review needed: Vera (caching and logout sweep), Finn (headers), Quinn (PWA tests).
