# Playwright configuration, projects and devices

**Official source(s):**
- https://playwright.dev/docs/test-projects
- https://playwright.dev/docs/emulation
- https://playwright.dev/docs/test-webserver

**Date retrieved:** 2026-12-14  
**Prepared for:** Quinn (`qa-engineer`)

## Relevant technical information

- Projects per device via `devices['Pixel 7']`, `devices['iPhone 13']`; `webServer` starts the app before tests.
- Spreading `devices['iPhone 13']` defaults to WebKit — set `browserName: 'chromium'` here because only Chromium is installed (verified locally).
- 207 device descriptors in Playwright 1.63.0 (local run).

## Implementation guidance for HotelSync

- Default suite: mocked; live tests behind a flag and labelled LIVE.

## Known limitations

- Real Safari/WebKit behavior is NOT covered in this environment.
