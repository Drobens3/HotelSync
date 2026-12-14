import { defineConfig, devices } from "@playwright/test";

/*
 * Real-stack E2E: the built SPA (vite preview) talks to the LOCAL Supabase stack (Auth, PostgREST, Mailpit).
 * Nothing is mocked except where a spec says so. Service workers are blocked (no PWA tests yet).
 * Mobile = Pixel 7 descriptor on Chromium. WebKit/iPhone Safari is NOT covered (not installed).
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1, // one shared local stack + rate limits: serial and deterministic
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    serviceWorkers: "block",
    trace: "off",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: /(.*\.mobile|pwa|demo)\.spec\.ts/, // pwa/demo specs run under their own configs (playwright.pwa.config.ts, playwright.demo.config.ts)
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile",
      testMatch: /.*\.mobile\.spec\.ts/,
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    command: "npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
