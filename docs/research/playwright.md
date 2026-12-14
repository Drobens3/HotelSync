# Playwright — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (curl of official docs + local run) for Quinn (qa-engineer)

## Official sources

All pages were fetched on 2026-12-14 with `curl` (via a text-extraction helper) from playwright.dev. No third-party sources were used.

| Topic | URL |
|---|---|
| Installation / intro | https://playwright.dev/docs/intro |
| Test configuration | https://playwright.dev/docs/test-configuration |
| Projects | https://playwright.dev/docs/test-projects |
| Emulation (devices, viewport, offline) | https://playwright.dev/docs/emulation |
| Accessibility testing (axe) | https://playwright.dev/docs/accessibility-testing |
| Service workers | https://playwright.dev/docs/service-workers |
| Network (route, abort, glob patterns) | https://playwright.dev/docs/network |
| Mock APIs (fulfill, HAR) | https://playwright.dev/docs/mock |
| Web server | https://playwright.dev/docs/test-webserver |
| Authentication (storageState) | https://playwright.dev/docs/auth |
| Browsers (install, channels, headless shell) | https://playwright.dev/docs/browsers |
| CI intro | https://playwright.dev/docs/ci-intro |

## Relevant findings

### Platform and install
- Playwright Test bundles runner, assertions, isolation and parallelism; supports Chromium, WebKit and Firefox, "with native mobile emulation for Chrome (Android) and Mobile Safari". Source: https://playwright.dev/docs/intro
- System requirements listed: Node.js latest 22.x, 24.x or 26.x; Debian 12/13, Ubuntu 22.04/24.04/26.04. Source: https://playwright.dev/docs/intro
- Browser install: `npx playwright install --with-deps chromium`; `--only-shell` skips the full Chromium when only headless shell is used (e.g. CI); `PLAYWRIGHT_BROWSERS_PATH` overrides the browser cache location. Source: https://playwright.dev/docs/browsers
- By default headless runs use the separate "chromium headless shell"; `channel: 'chromium'` opts into the "new headless" mode (real Chrome build). Source: https://playwright.dev/docs/browsers
- Playwright's WebKit is built from WebKit main, not branded Safari; "for the closest-to-Safari experience you should run WebKit on mac". Source: https://playwright.dev/docs/browsers

### Configuration and projects
- Runner options are top level; browser/context options go in `use`. Canonical config (abridged):
  ```ts
  export default defineConfig({
    testDir: 'tests', fullyParallel: true, forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0, workers: process.env.CI ? 1 : undefined,
    globalTimeout: 60 * 60 * 1000, reporter: 'html',
    use: { baseURL: 'http://localhost:3000', trace: 'on-first-retry' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: { command: 'npm run start', url: 'http://localhost:3000', reuseExistingServer: !process.env.CI },
  });
  ```
  Source: https://playwright.dev/docs/test-configuration
- Projects with devices (doc example):
  ```ts
  { name: 'Mobile Chrome', use: { ...devices['Pixel 5'] } },
  { name: 'Mobile Safari', use: { ...devices['iPhone 12'] } },
  ```
  `npx playwright test --project=<name>` runs one project. Source: https://playwright.dev/docs/test-projects
- Project `dependencies: ['setup']` run first; if a dependency fails, dependents do not run; `--no-deps` ignores them; `teardown` is supported. Source: https://playwright.dev/docs/test-projects
- Projects can also split tests by `testMatch`/`testIgnore` (e.g. a "Smoke" project) and carry their own `retries`. Source: https://playwright.dev/docs/test-projects

### Emulation
- Device descriptors set userAgent, screen/viewport, `deviceScaleFactor`, `isMobile`, `hasTouch`. Library form: `browser.newContext({ ...devices['iPhone 13'] })`. Source: https://playwright.dev/docs/emulation
- Overrides (e.g. `viewport`, `isMobile`) must come after the device spread. Source: https://playwright.dev/docs/emulation
- `isMobile`: "Whether the meta viewport tag is taken into account and touch events are enabled." Source: https://playwright.dev/docs/emulation
- `locale`, `timezoneId`, `colorScheme`, `reducedMotion`, `forcedColors`, `contrast`, `permissions`, `geolocation` are all `use` options; `page.emulateMedia()` changes media per page. Source: https://playwright.dev/docs/emulation
- Offline: `use: { offline: true }` (config) or `context.setOffline(true)` (verified locally below). The doc notes offline emulation affects page navigations, `fetch()` and XHR; WebSocket behaviour differs per browser ("Do not rely on offline emulation to test WebSocket message loss or connection closure"). Source: https://playwright.dev/docs/emulation

### Service workers
- "Service workers are only supported on Chromium-based browsers." Source: https://playwright.dev/docs/service-workers
- Disable with `use: { serviceWorkers: 'block' }` (the other value is `'allow'`, the default — Inference from the API option, confirmed by the local run where `'allow'` registered a SW). Source: https://playwright.dev/docs/service-workers
- Wait for a SW: `const p = context.waitForEvent('serviceworker'); await page.goto(...); const sw = await p;`. The event fires before the SW controls the page, so wait for activation (doc gives a `controllerchange` snippet). Source: https://playwright.dev/docs/service-workers
- Requests made by the SW are visible to `browserContext.route()` and `browserContext.on('request')`; `request.serviceWorker()` is set and `request.frame()` throws. `response.fromServiceWorker()` is true when the SW's fetch handler answered. Source: https://playwright.dev/docs/service-workers
- Page-owned requests that a SW fetch handler intercepts are NOT routable; only the SW-owned request is. Source: https://playwright.dev/docs/service-workers
- Known limitation: "Requests for updated Service Worker main script code currently cannot be routed" (issue #14711). Source: https://playwright.dev/docs/service-workers
- If `page.route()` appears to miss events, set `serviceWorkers: 'block'`; MSW's own SW hides requests from `route()`. Source: https://playwright.dev/docs/network

### Network mocking
- `page.route()` / `browserContext.route()` with `route.fulfill()`, `route.continue()`, `route.abort()`, `route.fetch()` (patch real responses):
  ```ts
  await page.route('**/api/fetch_data', route => route.fulfill({ status: 200, body: testData }));
  await page.route('**/*.{png,jpg,jpeg}', route => route.abort());
  ```
  Source: https://playwright.dev/docs/network
- `route.fulfill({ json })` and `route.fulfill({ response, json })` for patched responses. Source: https://playwright.dev/docs/mock
- Headers such as Cookie/Host/Sec-Fetch-* are owned by the network stack and cannot be overridden in `route.continue()`. Source: https://playwright.dev/docs/network
- Glob semantics: `*` excludes `/`, `**` includes `/`, `?` is literal, `{a,b}` alternatives. Source: https://playwright.dev/docs/network
- HAR: `page.routeFromHAR('./hars/x.har', { url: '*/**/api/**', update: true })` records; `update: false` replays. Replay matches URL and method strictly (and POST payload). Source: https://playwright.dev/docs/mock

### Web server
- `webServer` options: `command`, `url`, `reuseExistingServer`, `timeout` (default 60000), `cwd`, `env` (inherits env plus `PLAYWRIGHT_TEST=1`), `gracefulShutdown`, `wait` (stdout/stderr regex), `stdout`/`stderr`. Multiple servers allowed; `testProject.webServer` starts a server only for that project. Source: https://playwright.dev/docs/test-webserver
- `baseURL` is honoured by `page.goto()`, `page.route()`, `page.waitForURL()` etc. Source: https://playwright.dev/docs/test-webserver

### Authentication
- Recommended: a `setup` project that logs in and saves `await page.context().storageState({ path: authFile })`; test projects use `storageState: 'playwright/.auth/user.json'` and `dependencies: ['setup']`. Add `playwright/.auth` to `.gitignore`. Source: https://playwright.dev/docs/auth
- IndexedDB is not saved by default; use `storageState({ path, indexedDB: true })` if tokens live there. Source: https://playwright.dev/docs/auth
- API-based login: `request.storageState({ path })` in setup. Per-worker accounts via a worker-scoped `workerStorageState` fixture keyed on `testInfo.parallelIndex` (for tests that mutate server state). Source: https://playwright.dev/docs/auth

### Accessibility
- Uses `@axe-core/playwright`:
  ```ts
  import AxeBuilder from '@axe-core/playwright';
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .include('#navigation-menu-flyout') // optional
    .exclude('#element-with-known-issue') // optional
    .analyze();
  expect(results.violations).toEqual([]);
  ```
  `disableRules()` exists for known issues. `analyze()` scans the current state, so wait for UI state first. Source: https://playwright.dev/docs/accessibility-testing
- Disclaimer in the doc: automated scans catch only some issues; manual assessment still required. Source: https://playwright.dev/docs/accessibility-testing

### CI
- Generated GitHub Actions workflow runs `npx playwright install --with-deps`, `npx playwright test`, then `actions/upload-artifact@v5` with `playwright-report/`. Use `globalTimeout` rather than a job-level timeout so the report is still produced. Source: https://playwright.dev/docs/ci-intro

## Local verification

Environment found: Node v22.23.5; global `playwright` 1.63.0 at `/opt/node22/lib/node_modules`; `frontend/package.json` pins `@playwright/test` 1.63.0 (installed in `frontend/node_modules`). `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`, containing `chromium-1243`, `chromium_headless_shell-1243`, `ffmpeg-1011` only. No `playwright install` was run.

### Run 1 — library script
Command (script at `/tmp/claude-0/s/389548840255/scratchpad/pw-check/check.js`, starts a local Node HTTP server serving a page, `/sw.js` and `/api/rooms`):
```
NODE_PATH=$(npm root -g) node check.js
```
Expected: device list printed; iPhone 13 context reports 390px width, DPR 3, touch; `navigator.onLine` false after `setOffline(true)`; a cached SW serves an offline reload; `serviceWorkers: 'block'` prevents registration; `page.route` mock answers; WebKit launch fails.

Actual output (verbatim, trimmed of nothing):
```
devices count: 207
iPhone/Pixel devices: ["iPhone 6","iPhone 6 landscape","iPhone 6 Plus","iPhone 6 Plus landscape","iPhone 7","iPhone 7 landscape","iPhone 7 Plus","iPhone 7 Plus landscape","iPhone 8","iPhone 8 landscape","iPhone 8 Plus","iPhone 8 Plus landscape","iPhone SE","iPhone SE landscape","iPhone SE (3rd gen)","iPhone SE (3rd gen) landscape","iPhone X","iPhone X landscape","iPhone XR","iPhone XR landscape"]
has 'iPhone 13': true has 'Pixel 7': true
iPhone 13 descriptor: {"userAgent":"Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1","viewport":{"width":390,"height":664},"screen":{"width":390,"height":844},"deviceScaleFactor":3,"isMobile":true,"hasTouch":true,"defaultBrowserType":"webkit"}
chromium version: 158.0.8127.88
iPhone13 metrics (online): {"w":390,"h":664,"dpr":3,"touch":true,"ua":"Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) Apple","onLine":true}
navigator.onLine after setOffline(true): false
navigator.onLine after setOffline(false): true
serviceworker event url: <base>/sw.js
controlled by SW: true
offline reload status: 200 fromServiceWorker: true h1: HotelSync check
block: SW registered? false context.serviceWorkers(): 0
routed fetch: {"source":"mock"}
webkit launch failed: browserType.launch: Executable doesn't exist at /opt/pw-browsers/webkit-2359/pw_run.sh
```
Matches expectations. Additional device names present (non-landscape): iPhone 12–15 families (incl. Pro/Max/Mini/Plus), Pixel 2 through Pixel 10 Pro XL (e.g. `Pixel 5`, `Pixel 7`, `Pixel 8`, `Pixel 9`, `Pixel 10`). `Pixel 7` has `defaultBrowserType: "chromium"`, viewport 412x839.

### Run 2 — test runner, iPhone device engine selection
Config in `/tmp/claude-0/s/389548840255/scratchpad/pw-check/runner/` with two projects: `{ ...devices['iPhone 13'] }` and `{ ...devices['iPhone 13'], browserName: 'chromium' }`, using `frontend/node_modules/@playwright/test`. Command: `node node_modules/@playwright/test/cli.js test`.

Actual output (key lines):
```
1) [iphone-default] ... Error: browserType.launch: Executable doesn't exist at /opt/pw-browsers/webkit-2359/pw_run.sh
[iphone-on-chromium] ... browserName= chromium width= 980
1 failed, 1 passed (517ms)
```
Findings: (a) a project spreading an iPhone descriptor runs on WebKit unless `browserName: 'chromium'` is set; (b) with `isMobile: true` and a page lacking `<meta name="viewport">`, layout width is 980px (Run 1 page had the meta tag and got 390px) — consistent with the doc's `isMobile` description.

## Technical limitations

- **WebKit and Firefox are not installed** in this container (`/opt/pw-browsers` has Chromium 1243 + headless shell only). True Mobile Safari engine tests cannot run here; iPhone tests must be "iPhone viewport/UA on Chromium". Installing browsers was out of scope for this task.
- **Service worker testing is Chromium-only** per the official docs, so PWA/offline tests cannot be validated on WebKit/Firefox by Playwright regardless of install.
- iPhone-on-Chromium is emulation of viewport, DPR, touch and UA only. It does not reproduce Safari's SW storage eviction, iOS install-to-home-screen, or WebKit rendering. Inference: real-device/Safari checks remain a manual step.
- Updated SW main-script requests cannot be routed (issue #14711) — SW update flows must be tested against a real server serving changed `sw.js`, not a mock.
- Offline emulation is not reliable for WebSocket semantics; if HotelSync uses WebSockets/SSE for live updates, offline behaviour of those channels must be tested differently.
- `@axe-core/playwright` is not in `frontend/node_modules`; npm registry reports version 4.14.1 available (`npm view`), not installed.
- The existing `frontend/playwright.config.ts` comment references `docs/DEPLOYMENT.md#end-to-end-tests`, which does not exist in the repo; `frontend/e2e/` is empty.

## Architecture implications for HotelSync

- Current state (repo): Next.js 16 frontend proxies `/api/*` to FastAPI on :8000 (`next.config.ts` rewrites), so auth cookies are first-party. The existing config has one `chromium` project, `baseURL` from `E2E_BASE_URL`, no `webServer`, trace off. No service worker or web manifest exists in `frontend/src` yet.
- Inference: because the browser only talks to the Next origin, `page.route('**/api/**')` can mock the whole backend for UI tests without CORS concerns — the mocked tier needs only the Next server.
- Inference: once a PWA service worker is added, it will intercept page fetches; per the docs those page-owned requests become unroutable. Mocked tests should therefore set `serviceWorkers: 'block'`, and a separate offline project should set `serviceWorkers: 'allow'` and test against a production build (`next build && next start`), since SW behaviour in `next dev` is typically different (Inference).
- Auth: login via the API in a `setup` project and reuse `storageState`. If HotelSync keeps auth in HttpOnly cookies (as the next.config comment implies), default `storageState` suffices; if offline data/tokens live in IndexedDB, use `indexedDB: true`.
- Multi-tenant RLS backend: live tests that mutate data should use per-worker accounts/tenants (worker-scoped storageState fixture) to avoid cross-test interference. Inference.
- Offline flows (front desk losing Wi-Fi) are testable in Chromium via `context.setOffline(true)` plus `response.fromServiceWorker()` assertions, as demonstrated in Run 1.

## Recommended implementation

Test matrix (projects in `frontend/playwright.config.ts`):

| Project | Device / options | Engine | Tier | Purpose |
|---|---|---|---|---|
| `setup` | API login, saves `playwright/.auth/*.json` | chromium | live | auth state |
| `desktop-chromium` | `devices['Desktop Chrome']`, `serviceWorkers: 'block'` | chromium | mocked | UI flows with `page.route('**/api/**')` |
| `pixel` | `devices['Pixel 7']`, `serviceWorkers: 'block'` | chromium | mocked | mobile layout, touch |
| `iphone-emulated` | `devices['iPhone 13']`, `browserName: 'chromium'` | chromium | mocked | iPhone viewport/UA/DPR (not Safari engine) |
| `a11y` | Desktop Chrome + Pixel 7, `@axe-core/playwright` with WCAG 2.x A/AA tags | chromium | mocked | automated a11y scan per key page |
| `offline-pwa` | `devices['Pixel 7']`, `serviceWorkers: 'allow'`, prod build | chromium | live (Next prod server; API mocked or live) | SW install, offline reload, queued writes |
| `e2e-live` | Desktop Chrome, `storageState`, `dependencies: ['setup']` | chromium | live | full stack with FastAPI + seed DB |
| `mobile-safari` (CI only, optional) | `devices['iPhone 13']` | webkit | live/mocked | real WebKit, no SW tests; requires `playwright install webkit` |

Sketch (Inference — assembled from documented options, not yet run against HotelSync):
```ts
export default defineConfig({
  testDir: './e2e', fullyParallel: true, forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0, globalTimeout: 30 * 60 * 1000,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', trace: 'on-first-retry' },
  webServer: { command: 'npm run build && npm run start', url: 'http://localhost:3000',
               reuseExistingServer: !process.env.CI, timeout: 180_000 },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    { name: 'desktop-chromium', testMatch: /mocked\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' } },
    { name: 'pixel', testMatch: /mocked\/.*\.spec\.ts/,
      use: { ...devices['Pixel 7'], serviceWorkers: 'block' } },
    { name: 'iphone-emulated', testMatch: /mocked\/.*\.spec\.ts/,
      use: { ...devices['iPhone 13'], browserName: 'chromium', serviceWorkers: 'block' } },
    { name: 'offline-pwa', testMatch: /offline\/.*\.spec\.ts/,
      use: { ...devices['Pixel 7'], serviceWorkers: 'allow' } },
    { name: 'e2e-live', testMatch: /live\/.*\.spec\.ts/, dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: 'playwright/.auth/manager.json' } },
  ],
});
```
Labelling convention: directory `e2e/mocked/`, `e2e/offline/`, `e2e/live/`, plus a `@mocked`/`@live` tag in test titles so `--grep @live` can be excluded when the backend is unavailable. Add `playwright/.auth` to `.gitignore`. Install `@axe-core/playwright` as a devDependency. Keep the backend (`uvicorn` on :8000) as a second `webServer` entry only for the live projects (`testProject.webServer`).

Offline test pattern (verified mechanics from Run 1):
```ts
const sw = context.waitForEvent('serviceworker');
await page.goto('/');
await sw;
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();                       // page now controlled
await context.setOffline(true);
const res = await page.reload();
expect(res?.fromServiceWorker()).toBe(true);
await expect(page.getByRole('heading')).toBeVisible();
```

## Open questions and decisions

1. Will HotelSync ship a hand-written SW, Workbox, or a Next PWA plugin? Affects how SW updates and caching are tested (update requests cannot be routed).
2. Is real WebKit coverage required in CI (needs `playwright install --with-deps webkit` on the runner)? It cannot be exercised in this container.
3. Where is offline data stored (IndexedDB vs Cache Storage)? Decides `storageState({ indexedDB: true })` use and offline-queue assertions.
4. Does the app use WebSockets/SSE for live room/booking updates? Offline emulation is unreliable for those.
5. Should a11y violations fail the build immediately, or start with a baseline (`disableRules`/`exclude`) and ratchet?
6. Live tier data strategy: seeded fixed tenant vs per-worker tenant creation via API.
7. Should headless runs use the default headless shell or `channel: 'chromium'` (new headless) for closer-to-Chrome PWA behaviour?
8. Restore or write the missing `docs/DEPLOYMENT.md#end-to-end-tests` section referenced by the current config.

## Research blockers

- WebKit and Firefox binaries are absent from `/opt/pw-browsers`; real Mobile Safari behaviour could not be verified locally (Run 2 failure output above).
- `@axe-core/playwright` was not installed, so no axe scan was executed locally; findings on AxeBuilder come from the docs only.
- No HotelSync service worker, manifest or e2e tests exist yet, so verification used a synthetic page/SW, not the app.
- The service-workers page was fetched at `/docs/service-workers`; the `service-workers-experimental` page was not needed and not reviewed.
