import { defineConfig, devices } from "@playwright/test";

// Requires the backend (with demo seed) on :8000 and the frontend on :3000.
// See docs/DEPLOYMENT.md#end-to-end-tests.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
