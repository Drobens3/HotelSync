import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { provisionUser } from "./helpers/users";
import { axePath, runAxe } from "./helpers/axe";

// REAL stack: built SPA + local Supabase (Phase 10 RPCs). Nothing mocked. Owner of a fresh demo hotel.
test.describe.configure({ mode: "serial" });

let ctx: BrowserContext;
let page: Page;
const sku = `E2E-${Date.now().toString(36).toUpperCase()}`;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  page = await ctx.newPage();
  await provisionUser(page, "Phase10");
});
test.afterAll(async () => { await ctx.close(); });

test("maintenance: create a work order, assign it and move it to in progress", async () => {
  await page.goto("/maintenance");
  await expect(page.getByText("No active work orders.")).toBeVisible();
  await page.getByRole("button", { name: "New work order" }).click();
  await page.getByLabel("Title").fill("Leaking tap e2e");
  await page.getByLabel("Category").selectOption("plumbing");
  await page.getByRole("button", { name: "Create work order" }).click();
  await expect(page.getByText("Work order created.")).toBeVisible();
  await expect(page.getByTestId("wo-row")).toContainText("Leaking tap e2e");
  await page.getByRole("button", { name: /Manage/ }).click();
  await page.getByLabel("Assign to").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Save assignment" }).click();
  await expect(page.getByText("Work order assigned.")).toBeVisible();
  await page.getByRole("button", { name: /Manage/ }).click();
  await page.getByLabel("Move to").selectOption("in_progress");
  await page.getByRole("button", { name: "Update status" }).click();
  await expect(page.getByText("Work order is now in progress.")).toBeVisible();
});

test("inventory: add an item, receive stock, then use it below the reorder level", async () => {
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("SKU").fill(sku.toLowerCase());
  await page.getByLabel("Name").fill("E2E towel");
  await page.getByLabel("Reorder level").fill("5");
  await page.getByLabel("Par level").fill("20");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("E2E towel added to the catalogue.")).toBeVisible();
  const row = page.getByTestId("inv-row").filter({ hasText: sku });
  await expect(row).toHaveAttribute("data-low", "true"); // 0 on hand, reorder 5
  await row.getByRole("button", { name: /Record movement/ }).click();
  await page.getByLabel("Reason").selectOption("receipt");
  await page.getByLabel(/^Quantity/).fill("10");
  await page.getByRole("button", { name: "Record movement", exact: true }).click();
  await expect(page.getByText(/on hand: 10/)).toBeVisible();
  await expect(page.getByTestId("inv-row").filter({ hasText: sku })).toHaveAttribute("data-low", "false");
  await page.getByTestId("inv-row").filter({ hasText: sku }).getByRole("button", { name: /Record movement/ }).click();
  await page.getByLabel("Reason").selectOption("usage");
  await page.getByLabel(/^Quantity/).fill("6");
  await page.getByRole("button", { name: "Record movement", exact: true }).click();
  await expect(page.getByText(/on hand: 4/)).toBeVisible();
  await expect(page.getByTestId("inv-row").filter({ hasText: sku })).toHaveAttribute("data-low", "true");
});

test("shifts: schedule a shift for myself, see the summary, cancel it", async () => {
  await page.goto("/shifts");
  await page.getByRole("button", { name: "New shift" }).click();
  await page.getByLabel("Staff member").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Schedule shift" }).click();
  await expect(page.getByText("Shift scheduled.")).toBeVisible();
  await expect(page.getByTestId("shift-row")).toContainText("07:00-15:00");
  await expect(page.getByTestId("staffing-summary")).toContainText("Total staff");
  await page.getByRole("button", { name: /Cancel shift/ }).click();
  await page.getByRole("button", { name: /Confirm cancel/ }).click();
  await expect(page.getByText("Shift cancelled.")).toBeVisible();
  await expect(page.getByTestId("shift-row")).toContainText("Cancelled");
});

test("reports: forecast is labelled as an estimate and analytics renders", async () => {
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "Occupancy forecast" })).toBeVisible();
  await expect(page.getByText("Estimate", { exact: true })).toBeVisible();
  await expect(page.getByTestId("forecast-row").first()).toBeVisible();
  await expect(page.getByTestId("an-revenue")).toBeVisible();
  await expect(page.getByTestId("an-by-source")).toBeVisible();
});

test("accessibility: no serious or critical axe violations on the four screens", async () => {
  test.skip(!axePath, "axe-core not found (set AXE_PATH)");
  for (const path of ["/maintenance", "/inventory", "/shifts", "/reports"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const bad = (await runAxe(page)).filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${path}: ${v.id} ${JSON.stringify(v.nodes.slice(0, 2).map((n) => n.target))}`)).toEqual([]);
  }
});
