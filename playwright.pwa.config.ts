import { defineConfig, devices } from "@playwright/test";

/*
 * PWA-only config: no Supabase global setup, own preview server on 4174 (the main config uses 4173).
 * Run: npx playwright test -c playwright.pwa.config.ts --trace off
 * Build first (npm run build); the web server only serves dist/.
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: /pwa\.spec\.ts/,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4174", serviceWorkers: "allow", trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "pixel", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4174 --strictPort",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
