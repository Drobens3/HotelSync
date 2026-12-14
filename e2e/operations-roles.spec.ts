import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { newUser, provisionUser, signUpAndConfirm, type TestUser } from "./helpers/users";
import { addMember } from "./helpers/db";
import { passwordLogin, rest } from "./helpers/api";

// REAL stack. Phase 10 role matrix for non-owner roles: UI hiding AND server enforcement (negative cases).
test.describe.configure({ mode: "serial" });

let owner: Page, ownerCtx: BrowserContext, org = "", pid = "", ownerToken = "";
const sku = `ROLE-${Date.now().toString(36).toUpperCase()}`;
let itemId = "";

async function asRole(browser: Browser, role: "housekeeping" | "front_desk"): Promise<{ ctx: BrowserContext; page: Page; u: TestUser }> {
  const u = newUser(role);
  const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await signUpAndConfirm(page, u);
  addMember(u.email, org, role);
  return { ctx, page, u };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  ownerCtx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  owner = await ownerCtx.newPage();
  const p = await provisionUser(owner, "P10Owner");
  org = p.org;
  const { token } = await passwordLogin(p.user.email, p.user.password);
  ownerToken = token;
  pid = ((await rest(token, "GET", "properties?select=id&limit=1")).json as { id: string }[])[0].id;
  const it = await rest(token, "POST", "rpc/create_inventory_item", { p_property_id: pid, p_sku: sku, p_name: "Role towel", p_unit: "each", p_category: "linen", p_reorder_level: 2, p_par_level: 10 });
  expect(it.status, it.text).toBeLessThan(300);
  itemId = it.json as string;
  const rc = await rest(token, "POST", "rpc/record_inventory_movement", { p_item_id: itemId, p_delta: 8, p_reason: "receipt", p_unit_cost_minor: 1234, p_idempotency_key: `role-rc-${sku}` });
  expect(rc.status, rc.text).toBeLessThan(300);
});
test.afterAll(async () => { await ownerCtx.close(); });

test("housekeeping: no Reports nav, /reports blocked, inventory is usage-only with no cost anywhere", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ctx, page, u } = await asRole(browser, "housekeeping");
  try {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
    await expect(nav.getByRole("link", { name: "Inventory" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Reports" })).toHaveCount(0);

    await page.goto("/reports");
    await expect(page.getByText("Your role does not have access to this screen.")).toBeVisible();
    await expect(page.getByTestId("forecast-row")).toHaveCount(0);

    await page.goto("/inventory");
    await expect(page.getByText("Your role can record usage.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add item" })).toHaveCount(0);
    const row = page.getByTestId("inv-row").filter({ hasText: sku });
    await expect(row.getByRole("button", { name: /^Record usage/ })).toBeVisible();
    await expect(row.getByRole("button", { name: /^Edit/ })).toHaveCount(0);
    await row.getByRole("button", { name: /^Record usage/ }).click();
    await expect(page.getByLabel("Reason").locator("option")).toHaveText(["Usage (stock out)"]);
    await expect(page.getByLabel(/unit cost/i)).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/12\.34|1,?234/); // the receipt's unit cost never reaches this role's screen

    // server side: ledger (carries unit costs) unreadable, receipts and costed usage refused
    const { token } = await passwordLogin(u.email, u.password);
    const mv = await rest(token, "GET", "inventory_movements?select=id,unit_cost_minor");
    expect(mv.status).toBe(200);
    expect(mv.json).toEqual([]);
    const rc = await rest(token, "POST", "rpc/record_inventory_movement", { p_item_id: itemId, p_delta: 5, p_reason: "receipt", p_idempotency_key: `hk-rc-${sku}` });
    expect(rc.status).toBeGreaterThanOrEqual(400);
    const cost = await rest(token, "POST", "rpc/record_inventory_movement", { p_item_id: itemId, p_delta: -1, p_reason: "usage", p_unit_cost_minor: 5, p_idempotency_key: `hk-c-${sku}` });
    expect(cost.status).toBeGreaterThanOrEqual(400);
    const an = await rest(token, "POST", "rpc/get_analytics_report", { p_property_id: pid, p_from: "2026-01-01", p_to: "2026-01-31" });
    expect(an.status).toBeGreaterThanOrEqual(400);
    const fc = await rest(token, "POST", "rpc/get_occupancy_forecast", { p_property_id: pid, p_from: "2026-12-14", p_days: 7 });
    expect(fc.status).toBeGreaterThanOrEqual(400);
    const add = await rest(token, "POST", "rpc/create_inventory_item", { p_property_id: pid, p_sku: `${sku}-X`, p_name: "x", p_unit: "each", p_category: "linen", p_reorder_level: 1, p_par_level: 2 });
    expect(add.status).toBeGreaterThanOrEqual(400);

    // the permitted action works: usage, no cost
    await page.getByLabel(/^Quantity/).fill("1");
    await page.getByRole("button", { name: "Record movement", exact: true }).click();
    await expect(page.getByText(/on hand: 7/)).toBeVisible();
  } finally { await ctx.close(); }
});

test("front desk: forecast yes, analytics no (UI note + server refusal), cannot add inventory", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ctx, page, u } = await asRole(browser, "front_desk");
  try {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
    await expect(nav.getByRole("link", { name: "Reports" })).toBeVisible();
    await page.goto("/reports");
    await expect(page.getByRole("heading", { name: "Occupancy forecast" })).toBeVisible();
    await expect(page.getByTestId("forecast-row").first()).toBeVisible();
    await expect(page.getByTestId("analytics")).toHaveCount(0);
    await expect(page.getByText("The analytics report is available to owners, managers, accountants and viewers.")).toBeVisible();

    const { token } = await passwordLogin(u.email, u.password);
    const an = await rest(token, "POST", "rpc/get_analytics_report", { p_property_id: pid, p_from: "2026-01-01", p_to: "2026-01-31" });
    expect(an.status).toBeGreaterThanOrEqual(400);
    const fc = await rest(token, "POST", "rpc/get_occupancy_forecast", { p_property_id: pid, p_from: "2026-12-14", p_days: 7 });
    expect(fc.status).toBe(200);
    const add = await rest(token, "POST", "rpc/create_inventory_item", { p_property_id: pid, p_sku: `${sku}-FD`, p_name: "x", p_unit: "each", p_category: "linen", p_reorder_level: 1, p_par_level: 2 });
    expect(add.status).toBeGreaterThanOrEqual(400);
    const sh = await rest(token, "POST", "rpc/create_shift", { p_property_id: pid, p_user_id: (await passwordLogin(u.email, u.password)).userId, p_department: "front_desk", p_shift_date: "2026-12-20", p_starts_at: "07:00", p_ends_at: "15:00" });
    expect(sh.status).toBeGreaterThanOrEqual(400);
  } finally { await ctx.close(); }
  void ownerToken;
});
