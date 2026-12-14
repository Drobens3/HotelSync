# Network mocking, offline and service workers

**Official source(s):**
- https://playwright.dev/docs/network
- https://playwright.dev/docs/service-workers
- https://playwright.dev/docs/accessibility-testing

**Date retrieved:** 2026-12-14  
**Prepared for:** Quinn (`qa-engineer`)

## Relevant technical information

- `page.route()` mocks requests; `context.setOffline(true)` emulates offline (not WebSockets).
- `serviceWorkers: 'block'|'allow'`; requests handled by a SW bypass `page.route()` — use 'block' for mocked tests.
- Accessibility: `@axe-core/playwright` AxeBuilder with WCAG tags (here axe-core injected directly).

## Implementation guidance for HotelSync

- Each security rule gets a negative e2e test.

## Known limitations

- Updated sw.js requests cannot be routed (Playwright issue #14711 per docs).
