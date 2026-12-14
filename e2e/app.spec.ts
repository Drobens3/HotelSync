import { expect, test, type Page, type BrowserContext } from "@playwright/test";
import { passwordLogin, rest } from "./helpers/api";
import { provisionUser } from "./helpers/users";
import { env } from "./helpers/env";

// REAL stack: onboarding calls the real create_organization RPC with demo data (150 rooms).
test.describe.configure({ mode: "serial" });

let ctx: BrowserContext;
let page: Page;
let me: Awaited<ReturnType<typeof provisionUser>>;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  page = await ctx.newPage();
  me = await provisionUser(page, "App");
});
test.afterAll(async () => { await ctx.close(); });

test("dashboard shows KPI tiles with plausible numbers; room-status totals 150", async () => {
  await page.goto("/dashboard");
  for (const id of ["kpi-occupancy", "kpi-in-house", "kpi-arrivals", "kpi-departures", "kpi-adr", "kpi-revpar", "kpi-revenue"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await expect(page.getByText(me.property).first()).toBeVisible();
  const occ = await page.getByTestId("kpi-occupancy-value").innerText();
  const pct = parseFloat(occ.replace("%", ""));
  expect(occ).toMatch(/^\d+(\.\d)?%$/);
  expect(pct).toBeGreaterThan(0);
  expect(pct).toBeLessThanOrEqual(100);
  const items = page.getByTestId("room-status-breakdown").locator("li");
  const counts = await items.evaluateAll((els) => els.map((e) => Number(e.querySelector("span.font-semibold")!.textContent!.replace(/,/g, ""))));
  expect(counts.length).toBe(7);
  expect(counts.reduce((a, b) => a + b, 0)).toBe(150);
  await expect(page.getByTestId("kpi-adr-value")).toHaveText(/^\$\d/);
});

test("UI KPI values match get_dashboard called directly over REST with the user's JWT (same business date)", async () => {
  await page.goto("/dashboard");
  const date = await page.getByLabel("Business date").inputValue();
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByTestId("kpi-occupancy-value")).toBeVisible();
  const { token } = await passwordLogin(me.user.email, me.user.password);
  const props = await rest(token, "GET", "properties?select=id,name");
  const prop = (props.json as { id: string; name: string }[]).find((p) => p.name === me.property)!;
  const dash = await rest(token, "POST", "rpc/get_dashboard", { p_property_id: prop.id, p_business_date: date });
  expect(dash.status).toBe(200);
  const d = dash.json as {
    business_date: string; in_house: number; rooms: { total: number; by_status: Record<string, number> };
    occupancy: { percent: number; occupied: number; sellable: number };
    arrivals: { expected: number; checked_in: number }; departures: { expected: number; checked_out: number };
    revenue: { room_revenue_today_minor: number; adr_minor: number; revpar_minor: number };
  };
  expect(d.business_date).toBe(date);
  expect(d.rooms.total).toBe(150);
  const usd = (minor: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
  await expect(page.getByTestId("kpi-occupancy-value")).toHaveText(`${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(d.occupancy.percent)}%`);
  await expect(page.getByTestId("kpi-in-house-value")).toHaveText(String(d.in_house));
  await expect(page.getByTestId("kpi-arrivals-value")).toHaveText(`${d.arrivals.checked_in} / ${d.arrivals.expected}`);
  await expect(page.getByTestId("kpi-departures-value")).toHaveText(`${d.departures.checked_out} / ${d.departures.expected}`);
  await expect(page.getByTestId("kpi-adr-value")).toHaveText(usd(d.revenue.adr_minor));
  await expect(page.getByTestId("kpi-revpar-value")).toHaveText(usd(d.revenue.revpar_minor));
  await expect(page.getByTestId("kpi-revenue-value")).toHaveText(usd(d.revenue.room_revenue_today_minor));
  // independent cross-check: occupied rooms counted from raw table rows must equal the RPC breakdown
  const rows = await rest(token, "GET", `rooms?property_id=eq.${prop.id}&select=status&limit=1000`);
  const raw = (rows.json as { status: string }[]).filter((r) => r.status === "occupied").length;
  expect(raw).toBe(d.rooms.by_status.occupied);
});

test("changing the business date reloads the dashboard (still 150 rooms)", async () => {
  await page.goto("/dashboard");
  await page.getByLabel("Business date").fill("2026-01-15");
  await expect(page.getByTestId("room-status-breakdown")).toBeVisible();
  await expect(page.getByText("150 rooms in total")).toBeVisible();
});

test("rooms page lists 150 rooms; status filter and search work", async () => {
  await page.goto("/rooms");
  await expect(page.getByTestId("room-count")).toHaveText("Showing 150 of 150 rooms");
  await expect(page.getByTestId("room-row")).toHaveCount(150);
  await page.getByLabel("Status").selectOption("occupied");
  const text = await page.getByTestId("room-count").innerText();
  const n = Number(/Showing (\d+) of 150/.exec(text)![1]);
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(150);
  await expect(page.getByTestId("room-row")).toHaveCount(n);
  for (const s of await page.getByTestId("room-status").allInnerTexts()) expect(s).toBe("Occupied");
  await page.getByLabel("Status").selectOption("all");
  await page.getByLabel("Search rooms").fill("1001");
  await expect(page.getByTestId("room-count")).toHaveText("Showing 1 of 150 rooms");
  await expect(page.getByTestId("room-row")).toContainText("1001");
  await page.getByLabel("Search rooms").fill("zzz-no-such-room");
  await expect(page.getByText("No rooms match your filters.")).toBeVisible();
});

test("settings: display name change persists after reload", async () => {
  await page.goto("/settings");
  const newName = `Renamed ${Date.now().toString(36)}`;
  await page.getByLabel("Display name").fill(newName);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue(newName);
  await expect(page.getByTestId("memberships")).toContainText("Owner");
  // and a too-short name is rejected
  await page.getByLabel("Display name").fill("x");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter at least 2 characters.")).toBeVisible();
  // server truth
  const { token, userId } = await passwordLogin(me.user.email, me.user.password);
  const prof = await rest(token, "GET", `profiles?id=eq.${userId}&select=display_name`);
  expect((prof.json as { display_name: string }[])[0].display_name).toBe(newName);
  expect(env.supabaseUrl).toBeTruthy();
});
