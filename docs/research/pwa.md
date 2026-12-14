# Progressive Web Apps — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (curl of official MDN docs) for Pip (pwa-mobile-engineer)

## Official sources

All pages were fetched as text with `curl` on 2026-12-14. Browser-compatibility tables on MDN are rendered by JavaScript and were **not** present in the fetched text (see Research blockers).

1. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps (index of guides and how-tos)
2. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable (last modified Dec 10, 2026)
3. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation
4. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching
5. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Best_practices
6. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest (last modified Aug 8, 2025)
7. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display
8. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/icons
9. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/start_url
10. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/scope
11. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/id
12. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons
13. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt
14. https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
15. https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register
16. https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/skipWaiting
17. https://developer.mozilla.org/en-US/docs/Web/API/Clients/claim
18. https://developer.mozilla.org/en-US/docs/Web/API/Cache
19. https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event
20. https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
21. https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel

## Relevant findings

### Installability criteria

- A manifest is mandatory: "For a web app to be a PWA it must be installable, and for it to be installable it must include a manifest." [2]
- Every page needs the link: "If the PWA has more than one page, every page must reference the manifest in this way." [2]
- Chromium required members [2]: "Chromium-based browsers, including Google Chrome, Samsung Internet, and Microsoft Edge, require that the manifest includes the following members:"
  - `name` or `short_name`
  - "`icons` must contain a 192px and a 512px icon"
  - `start_url`
  - `display` and/or `display_override`
  - "`prefer_related_applications` must be false or not present"
- `id` is recommended: "Though not required, it is recommended that app manifests specify an id field." [2] The `id` page says "You should always include an id in your manifest" because "It keeps the app's identity stable if its start_url changes." [11]
- Transport: "it must be served using the https protocol, or from a local development environment using localhost or 127.0.0.1". This is "a more stringent requirement than secure context", which allows `file://`. [2]
- Service worker: "While not a requirement for a PWA to be installable, many PWAs use service workers to provide an offline experience." [2] MDN does not list a service worker as an install requirement for any browser.
- `start_url` "On some browsers the start_url must be specified for a PWA to be installable"; MDN suggests `"start_url": "./"` for the default behaviour. [9]

### Per-platform install behaviour

From [2]:
- Android: "The only browsers that install PWAs as WebAPKs are Chrome on devices with Google Mobile Services (GMS), and Samsung Internet on Samsung devices." Other Android browsers (Firefox, Edge, Opera, Chrome without GMS) "add a browser-badged homescreen shortcut that opens the site in the browser."
- iOS: "On iOS 16.3 and earlier, PWAs can only be installed with Safari." "On iOS 16.4 and later, PWAs can be installed from the Share menu in Safari, Chrome, Edge, Firefox, and Orion."
- Desktop: Chromium installs PWAs on all desktop OSes; Safari offers "Add to Dock (File > Add to Dock...) on macOS Sonoma (Safari 17) and later"; "Firefox does not support installing PWAs using a manifest file."
- Install prompt customisation: `description` and `screenshots` are shown "on Android only". [2]

### Install UI (Chromium prompt and newer mechanisms)

- MDN lists three in-app mechanisms [2][13]: the `<install>` element ("requiring no JavaScript"), `Navigator.install()`, and the `beforeinstallprompt` event.
- `beforeinstallprompt` "is an older mechanism ... and should only be used as a fallback for non-supporting browsers." [2][19] It is marked "Limited availability ... not Baseline". [19]
- Pattern [13][19]: call `event.preventDefault()`, keep the `BeforeInstallPromptEvent`, show a hidden button, then call `prompt()`. The result's `outcome` is "accepted" or "dismissed". `prompt()` can be called only "once for each BeforeInstallPromptEvent instance".
- The event does not fire if "The PWA is already installed", if "The app does not pass the PWA installation criteria", or if the app "is not installable on the current device". [13]
- "There's no guaranteed time this event is fired, but it usually happens on page load." [19]
- `appinstalled` fires on `window` after installation. Use it to hide in-app install UI. [13]
- `<install>` and `install()` need a manifest ID. "The examples in this section assume that the app manifests specify an id field." [13]

### Safari / iOS specifics

- iOS installs through the Share menu (see above). [2]
- MDN `rel` reference: "Apple's iOS does not use this link type [icon], nor the sizes attribute ... to select a webpage icon for Web Clip or a start-up placeholder. Instead it uses the non-standard apple-touch-icon and apple-touch-startup-image respectively." `apple-touch-icon` "Specifies the icon for a web application on an iOS device." [21]
- Safari storage: "Safari proactively evicts data when cross-site tracking prevention is turned on. If an origin has no user interaction ... in the last seven days of browser use, its data created from script will be deleted." [20]
- WebKit quota: a site "saved ... as a web app on the Home Screen or the Dock ... uses the same origin quota as the browser app (around 60% of disk space)". [20]

### Manifest link tag and MIME type

- `<link rel="manifest" href="manifest.json" />` goes in `<head>`. [6]
- "The .webmanifest extension is specified in the Media type registration section of the specification (the response of the manifest file should return Content-Type: application/manifest+json). Browsers generally support manifests with other appropriate extensions like .json (Content-Type: application/json)." [6]
- "If the manifest requires credentials to fetch, the crossorigin attribute must be set to use-credentials, even if the manifest file is in the same origin". [6]
- Splash screens are generated from `name`, `background_color` and `icons`. [6]

### Manifest members

- `display`: values `fullscreen`, `standalone`, `minimal-ui`, `browser`. The default is `browser`. Fallback chain: "fullscreen → standalone → minimal-ui → browser". The `display-mode` media feature reflects the actual mode. [7]
- `start_url`: "is a hint for browsers". It must be same-origin. If it is relative, it "is resolved against the manifest file's URL". Privacy: "It is bad practice to include any information in start_url that could uniquely identify users." [9]
- `scope`: if it is missing or invalid, it is the start_url "after removing its filename, query, and fragment". "The scope is invalid if start_url is not a subset of the scope URL." Out-of-scope pages show the URL bar and are not blocked. [10]
- `id`: must be same-origin with `start_url`. If it is not specified, `start_url` is used. "As a recommended practice, use a leading / to specify that the id is a root-relative URL path." [11]
- `icons`: only `src` is required. `purpose` takes `monochrome`, `maskable` or `any` (the default). Icon fetching "is governed by the Content Security Policy ... specifically by the img-src directive." [8]

### Icons

- The source design should be "at least 1024x1024 pixels, or scalable to that size". [12]
- Maskable: "The safe zone ... is defined as a circle which diameter is 80% of the icon's minimum dimension." Give a maskable icon "an opaque background color to fill the entire icon area." "On Android, non-maskable icons are centered within the circular mask and given a white background". [12]
- MDN says SVG is supported by "some operating systems". It advises: "To support all OSs and small sizes, create PNG versions of your icon as well." [12]

### Service worker lifecycle

From [14] unless stated otherwise:
- HTTPS is required: "Service workers are restricted to running across HTTPS for security reasons"; "localhost is considered a secure origin".
- Registration: `navigator.serviceWorker.register("/sw.js", { scope: "/" })` with feature detection. "The default scope for a service worker is the directory where the worker is located." The scope "can be broadened (or narrowed) with the Service-Worker-Allowed header."
- Registration fails without a secure context, with a wrong path, with a cross-origin script, with a scope that is too broad, or when "Browser-specific settings are enabled, such as blocking all cookies, private browsing mode".
- `install` "is always the first one sent to a service worker". `event.waitUntil(cache.addAll(...))` means that "if the promise is rejected, the installation fails".
- First worker: "it receives an activate event without waiting for open pages to close." Existing documents "will have to be reloaded to actually be controlled" unless the worker calls `clients.claim()`.
- Update: "the new version waits while the old version is still controlling clients". "The new service worker can call skipWaiting() to ask to be activated without waiting for open pages to be closed."
- `skipWaiting()` "forces the waiting service worker to become the active service worker. Use this method with Clients.claim() to ensure that updates ... take effect immediately". [16]
- `claim()` caveat: "this results in your service worker controlling pages that loaded regularly over the network, or possibly via a different service worker." [17]
- `fetch` "fires every time any resource controlled by a service worker is fetched", including cross-origin subresources. "If we don't call respondWith() for a given request, then the request is sent to the network as if the service worker had not intercepted it." [4]
- Responses must be cloned before they are cached: "request and response streams can only be read once."
- Navigation preload: enable it in `activate` with `registration.navigationPreload.enable()` and use `event.preloadResponse`.
- Workers are stopped when idle. For Chrome, the cases include "idle for 30 seconds" and a `waitUntil()` promise of "more than 5 minutes". [3]
- `updateViaCache` (`'all'`, `'imports'`, `'none'`) controls whether the HTTP cache is used when the worker script is updated. It "only refers to the service worker script and its imports". [15]

### Caching strategies

From [4]:
- **Cache first** (precache in `install`): for resources "that will not change for this version of the app ... For example, the basic user interface". Keep a network fallback because "it is possible for the cache to be cleared".
- **Cache first with cache refresh / stale-while-revalidate**: "a good choice when responsiveness is important, and freshness is somewhat important but not essential."
- **Network first**: "important to get the most fresh response possible, but for which a cached resource is better than nothing."
- **Network only**: "There are still requests for which no response is better than a possibly-outdated response, and for which only a 'network only' strategy is appropriate."
- "for some types of requests, such as POST requests, caching is never appropriate."
- Precaching happens on every visit: "Even if the user never installs your site as a PWA, its service worker will be installed and activated."

### Offline fallback

- [3] and [14] show a cache-first handler that, on network failure, returns `caches.match(fallbackUrl)`, else `new Response("Network error happened", { status: 408 })`.
- Best practice: "At the very least, your PWA should provide a custom offline page that informs the user that they are offline instead of showing the generic browser error page." [5]

### Cache security, Cache-Control and versioning

- "The caching API doesn't honor HTTP caching headers." [18]
- "Items in a Cache do not get updated unless explicitly requested; they don't expire unless deleted." [18]
- "Make sure to version caches by name and use the caches only from the version of the script that they can safely operate on." [18]
- The Cache interface "is exposed to windowed scopes as well as workers". Any same-origin script can read it. [18]
- Clean up old caches in `activate`: "the service worker can be sure that no previous versions of the service worker are running". [4][14]
- Eviction "deletes all of its data, not parts of it". [20] "The user can also clear an app's cache at any time." [4]
- An HTTP error response "will not trigger an exception". `fetch()` resolves for 404/500, so code must check `response.ok`. [18]
- Private browsing: "stored data is usually deleted when the private browsing mode ends." [20]

## Technical limitations

- Inference: because the Cache API ignores `Cache-Control` [18], a server header such as `Cache-Control: no-store` on `/api/*` does **not** stop a service worker from writing that response into Cache Storage. The only protection is service worker code that never calls `cache.put` for those requests.
- Cache Storage is readable by any same-origin script [18]. Inference: an XSS bug would expose anything we cache, so we cache nothing private.
- Firefox desktop cannot install from a manifest [2]. Android browsers other than Chrome-with-GMS and Samsung Internet only create a browser-badged shortcut [2].
- iOS has no `beforeinstallprompt` documented by MDN. The flow is the Share menu [2]. Inference: we need a manual "Add to Home Screen" hint for iOS users.
- `description` and `screenshots` affect the install prompt "on Android only". [2]
- Safari's seven-day proactive eviction [20] can remove the offline shell. The service worker must tolerate an empty cache and fall back to the network [4].
- `beforeinstallprompt` is not Baseline [19]. Support for `<install>` and `Navigator.install()` could not be confirmed (compat tables were not rendered).
- Service workers may not register in private browsing or when cookies are blocked [14]. The app must work without one.
- With `skipWaiting()` plus `clients.claim()`, a page loaded under the old version can suddenly be controlled by the new version [17]. Inference: hashed Next.js chunks from the old build may then be missing from the new cache, so a reload prompt is safer.

## Architecture implications for HotelSync

Context from the repo: the frontend is Next.js 16 (`/home/user/HotelSync/frontend`, `output: "standalone"`). `/api/*` is rewritten to FastAPI and auth uses first-party cookies (`next.config.ts`). Routes include `/`, `(auth)`, `/app` (authenticated PMS), `/privacy` and `/terms`.

- **Never cache** in Cache Storage (or IndexedDB):
  - any `/api/*` request or response
  - any Supabase (or other cross-origin) API, auth or storage response
  - auth tokens, cookies or session payloads
  - guest records, reservations, folios, invoices or payment data
  - AI assistant conversations
  - any non-GET request
- Authenticated HTML (`/app/*` navigations) is **network-only**. Inference: a cached authenticated page can contain server-rendered guest data, which the Cache API keeps indefinitely [18] and would expose after logout on a shared front-desk device.
- **Only cache:** the static shell assets (hashed `/_next/static/*`, icons, fonts, the manifest), public pages (`/`, `/privacy`, `/terms`, optionally the login page shell) and `/offline.html`.
- **Offline behaviour:** when a navigation fails, serve `/offline.html` [3][5]. Inside the running app, show a visible offline indicator (`navigator.onLine` plus `online`/`offline` events, and fetch failures).
- **No fake offline transactions.** Check-ins, payments, folio postings and room-status changes must not be queued or shown as successful while offline. Disable these actions with a clear message. Background Sync [3] is out of scope for financial or guest writes.
- **Logout:** Inference: the logout handler should call `caches.keys()` and delete everything except the versioned static cache as a defence-in-depth sweep.
- **Fingerprinting:** do not put user, hotel or property IDs in `start_url` [9].
- **CSP:** if a CSP is added later, `img-src` must allow the icon origin [8], and `worker-src`/`script-src` must allow `/sw.js` (Inference: worker-src is not covered in the pages read).

## Recommended implementation

### Manifest (`frontend/public/manifest.webmanifest`, served as `application/manifest+json`)

```json
{
  "id": "/",
  "name": "HotelSync",
  "short_name": "HotelSync",
  "description": "Hotel property management",
  "start_url": "/app",
  "scope": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#0f172a",
  "prefer_related_applications": false,
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-maskable-192.png", "sizes": "192x192", "type": "image/png", "purpose": "maskable" },
    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

- Colors are placeholders. Take them from the design tokens.
- Inference: `start_url: "/app"` sends logged-out users through the existing auth redirect. `"/"` is the alternative (decision below).
- Alternatively use Next's `app/manifest.ts` metadata route, which emits `/manifest.webmanifest` and the `<link>` on every page. Inference: verify this against the Next.js docs, which were not read here.
- `<head>` additions in `src/app/layout.tsx`: `<link rel="manifest" href="/manifest.webmanifest">` [2][6] and `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">` [21]. Inference: use a 180x180 opaque PNG (the size comes from Apple guidance, which MDN does not state).
- Icons: start from a 1024x1024 source [12]. For maskable icons, keep the logo inside the central 80% circle on an opaque background [12].

### Service worker (`frontend/public/sw.js`, scope `/`)

- Register only in production, after `load`, with feature detection [14]: `navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })` [15].
- Serve `/sw.js` with `Cache-Control: no-cache` (Inference: this belt-and-braces with `updateViaCache: "none"` ensures that updates are picked up).
- Version the cache name from the build ID, for example `hotelsync-static-<BUILD_ID>` [18].
- `install`: precache `/offline.html`, the icons and the manifest with `event.waitUntil(cache.addAll(...))` [4]. Keep the list tiny so that install does not fail.
- `activate`: delete every cache that is not the current name [14][18]. Optionally enable navigation preload [14].
- Updates: do **not** call `skipWaiting()` automatically. When `registration.waiting` exists, show an "Update available — reload" toast that posts a message to the worker. The worker then calls `skipWaiting()`, and the page reloads on `controllerchange` [16][17].

Strategy per route class (the handler is only for `GET` and same-origin requests; everything else gets no `respondWith`, so it passes straight to the network [4]):

| Route class | Strategy | Cache? |
|---|---|---|
| `/api/*`, any cross-origin (Supabase etc.), non-GET | no `respondWith` (pass-through) | Never |
| Navigations to `/app/*`, `(auth)` callbacks | network-only, on failure `offline.html` | Never |
| `/_next/static/*` (content-hashed) | cache-first [4] | Yes |
| `/icons/*`, `/manifest.webmanifest`, fonts | cache-first (precached) | Yes |
| Public pages `/`, `/privacy`, `/terms` | network-first with cache fallback [4], then `offline.html` | Yes (public only) |
| `/offline.html` | precached | Yes |

- Cache only when `response.ok` and `response.type === "basic"` [4][18].
- Inference: also skip caching when the request carries `Authorization` or the response has `Cache-Control: private`/`no-store`, as a second guard.

### Install UI

- Chromium: implement `<install>` / `navigator.install()` with feature detection, falling back to `beforeinstallprompt` [13]. Hide the button after `appinstalled` [13].
- iOS: show a one-time dismissible hint ("Share → Add to Home Screen"). Show it only when not in `display-mode: standalone` [7].
- Use `@media (display-mode: standalone)` for app-mode styling [7].

### Testing

- Inference: add Playwright checks that the manifest returns 200 with the correct content type, that `sw.js` registers, that an offline navigation shows `offline.html`, and that `caches` contains no `/api/` keys after an authenticated session.

## Open questions and decisions

1. `start_url`: `/app` (go straight into the PMS) or `/` (landing page)? Recommendation: `/app`.
2. Should the login page shell be cached so it renders offline? The login itself always needs the network.
3. Use the Next.js `app/manifest.ts` route or a static `public/manifest.webmanifest`? Either way, confirm the served `Content-Type`.
4. Should a CSP (with `worker-src 'self'`) be added alongside the PWA work?
5. Brand colors and icon artwork: who supplies the 1024px source and the maskable variant?
6. Should a library (for example Serwist/Workbox) be used, or a hand-written ~100-line `sw.js`? A hand-written worker is easier to audit for the "never cache private data" rule.
7. Shared front-desk devices: is the logout cache sweep plus network-only authenticated HTML enough, or should the service worker refuse to cache anything at all on `/app`? (The current proposal already refuses.)

## Research blockers

- MDN browser-compatibility tables are rendered client-side and were absent from the curl text. The BCD JSON endpoint returned 404. Per-browser support for `<install>`, `Navigator.install()`, `beforeinstallprompt`, `display_override`, `id` and the icon `purpose` values could not be verified.
- MDN does not state whether any browser currently requires a service worker or a `fetch` handler for installability. It says a service worker is "not a requirement" [2]. Chrome's own docs (developer.chrome.com / web.dev) were not read because only developer.mozilla.org was in scope.
- Apple's documentation (apple-touch-icon sizes, iOS standalone behaviour, iOS push/badging) was not read. The 180x180 size is marked as an Inference.
- The Next.js docs for `app/manifest.ts` and for serving `sw.js` headers were not read.
- The "Installing and uninstalling web apps", display_override and Storage API `persist()` pages were not read in detail.
