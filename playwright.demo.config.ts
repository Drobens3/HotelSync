import { defineConfig, devices } from "@playwright/test";

/*
 * FULL-STACK demo run (local): the built SPA + every netlify/functions/*.mts served by scripts/dev-functions.mjs on :8888,
 * talking to the LOCAL Supabase stack (Auth, PostgREST, Mailpit). /api/* is therefore real code, not mocked.
 * Live AI is OFF (no key, AI_LIVE_ENABLED unset). Weather calls the real Open-Meteo through the server (free, allowed).
 * Not a hosted-site test. It does NOT reset the database; every test creates its own throw-away users.
 * Screenshots: DEMO_SCREENSHOTS=1 npx playwright test -c playwright.demo.config.ts --trace off
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: /demo\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:8888", serviceWorkers: "block", trace: "off" },
  projects: [{ name: "demo-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 } }],
  webServer: {
    command: "npm run build && node scripts/dev-functions.mjs",
    url: "http://127.0.0.1:8888/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: { NODE_USE_ENV_PROXY: "1" },
  },
});
