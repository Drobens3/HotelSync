import { expect, test, type Page, type BrowserContext } from "@playwright/test";
import { axePath, runAxe } from "./helpers/axe";
import { provisionUser } from "./helpers/users";

// axe-core injected from an already-installed copy (NOT a repo dependency). Skips if none is found.
test.skip(!axePath, "axe-core not found (set AXE_PATH or install it outside the repo); not added as a dependency");

let ctx: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  page = await ctx.newPage();
});
test.afterAll(async () => { await ctx.close(); });

async function scan(path: string, ready: () => Promise<void>, testInfo: import("@playwright/test").TestInfo) {
  await page.goto(path);
  await ready();
  const v = await runAxe(page);
  const summary = v.map((x) => `${x.id} (${x.impact}) x${x.nodes.length}: ${x.help} @ ${JSON.stringify(x.nodes.slice(0, 3).map((n) => n.target))}`);
  testInfo.annotations.push({ type: "axe-violations", description: summary.join(" | ") || "none" });
  console.log(`[axe ${path}] ${v.length} violation(s)${summary.length ? "\n  - " + summary.join("\n  - ") : ""}`);
  const serious = v.filter((x) => x.impact === "serious" || x.impact === "critical");
  expect(serious.map((x) => x.id), `serious/critical axe violations on ${path}`).toEqual([]);
}

test("axe WCAG 2.x A/AA: /login", async ({}, ti) => {
  await scan("/login", () => expect(page.getByRole("button", { name: "Sign in" })).toBeVisible(), ti);
});
test("axe WCAG 2.x A/AA: /signup", async ({}, ti) => {
  await scan("/signup", () => expect(page.getByRole("button", { name: "Create account" })).toBeVisible(), ti);
});
test("axe WCAG 2.x A/AA: /dashboard and /rooms (signed in, demo data)", async ({}, ti) => {
  await provisionUser(page, "A11y");
  await scan("/dashboard", () => expect(page.getByTestId("kpi-occupancy")).toBeVisible(), ti);
  await scan("/rooms", () => expect(page.getByTestId("room-count")).toBeVisible(), ti);
});

test("axe WCAG 2.x A/AA: operations screens (front desk, reservations, new reservation, housekeeping, guests)", async ({}, ti) => {
  // reuses the signed-in session of the previous test (same context)
  await scan("/front-desk", () => expect(page.getByTestId("fd-arrivals")).toBeVisible(), ti);
  await scan("/reservations", () => expect(page.getByTestId("reservation-count")).toBeVisible(), ti);
  await scan("/reservations/new", () => expect(page.getByRole("button", { name: "Search availability" })).toBeVisible(), ti);
  await scan("/housekeeping", () => expect(page.getByTestId("hk-room").first()).toBeVisible(), ti);
  await scan("/guests", () => expect(page.getByTestId("guest-row").first()).toBeVisible(), ti);
});

test("axe WCAG 2.x A/AA: public /how-it-works", async ({}, ti) => {
  await scan("/how-it-works", () => expect(page.getByRole("heading", { level: 1, name: "How HotelSync works" })).toBeVisible(), ti);
  await expect(page.getByRole("heading", { name: "Install HotelSync on your phone" })).toBeVisible();
});

test("axe WCAG 2.x A/AA: public /resources lists official Open-Meteo links", async ({}, ti) => {
  await scan("/resources", () => expect(page.getByRole("heading", { level: 1, name: "Resources" })).toBeVisible(), ti);
  await expect(page.getByRole("link", { name: /Open-Meteo forecast API/ })).toHaveAttribute("href", "https://open-meteo.com/en/docs");
});
