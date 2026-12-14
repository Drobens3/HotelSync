import { expect, test, type Page } from "@playwright/test";
import { provisionUser } from "./helpers/users";
import { axePath, runAxe } from "./helpers/axe";
import { passwordLogin, rest } from "./helpers/api";

// Phase 10 screens at phone width. REAL stack, Pixel 7 descriptor on CHROMIUM (WebKit/iPhone Safari not covered).
// Checks: no horizontal PAGE overflow (tables may scroll inside their own region), >=44px primary buttons, axe serious/critical.

async function seed(page: Page, email: string, password: string): Promise<void> {
  const { token, userId } = await passwordLogin(email, password);
  const props = await rest(token, "GET", "properties?select=id&limit=1");
  const pid = (props.json as { id: string }[])[0].id;
  const today = new Date().toISOString().slice(0, 10);
  const wo = await rest(token, "POST", "rpc/create_work_order", { p_property_id: pid, p_room_id: null, p_title: "Mobile tap leak", p_description: null, p_category: "plumbing", p_priority: "high" });
  expect(wo.status, wo.text).toBeLessThan(300);
  const item = await rest(token, "POST", "rpc/create_inventory_item", { p_property_id: pid, p_sku: `MOB-${Date.now().toString(36)}`, p_name: "Mobile towel", p_unit: "each", p_category: "linen", p_reorder_level: 5, p_par_level: 20 });
  expect(item.status, item.text).toBeLessThan(300);
  const mv = await rest(token, "POST", "rpc/record_inventory_movement", { p_item_id: item.json, p_delta: 3, p_reason: "receipt", p_idempotency_key: `mob-${Date.now()}` });
  expect(mv.status, mv.text).toBeLessThan(300);
  const sh = await rest(token, "POST", "rpc/create_shift", { p_property_id: pid, p_user_id: userId, p_department: "front_desk", p_shift_date: today, p_starts_at: "07:00", p_ends_at: "15:00" });
  expect(sh.status, sh.text).toBeLessThan(300);
  void page;
}

test("phase 10 screens at phone width: no page overflow, >=44px buttons, no serious/critical axe", async ({ page }) => {
  test.setTimeout(180_000);
  const { user } = await provisionUser(page, "P10Mobile");
  await seed(page, user.email, user.password);
  expect(page.viewportSize()!.width).toBeLessThan(500);

  const probes: Record<string, string> = { "/maintenance": "wo-row", "/inventory": "inv-row", "/shifts": "shift-row", "/reports": "forecast-row" };
  for (const [route, rowId] of Object.entries(probes)) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId(rowId).first()).toBeAttached(); // real data rendered, not an empty state
    await page.waitForLoadState("networkidle");

    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(o.sw, `${route}: scrollWidth ${o.sw} vs viewport ${o.iw}`).toBeLessThanOrEqual(o.iw);

    // wide tables must scroll inside their own region, not push the page
    for (const region of await page.locator("[role=region][aria-label]").all()) {
      const r = await region.boundingBox();
      if (r) expect(r.x + r.width, `${route}: scroll region exceeds viewport`).toBeLessThanOrEqual(o.iw + 1);
    }

    const small: string[] = [];
    for (const b of await page.locator("main button:visible").all()) {
      const bb = await b.boundingBox();
      if (bb && (bb.height < 44 || bb.width < 44)) small.push(`${(await b.innerText()).trim().slice(0, 30)} ${Math.round(bb.width)}x${Math.round(bb.height)}`);
    }
    expect(small, `${route}: buttons under 44px`).toEqual([]);

    test.skip(!axePath, "axe-core not found");
    const bad = (await runAxe(page)).filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${route}: ${v.id} ${JSON.stringify(v.nodes.slice(0, 2).map((n) => n.target))}`)).toEqual([]);
  }

  // forms open at phone width without overflow either
  await page.goto("/maintenance");
  await page.getByRole("button", { name: "New work order" }).click();
  await expect(page.getByLabel("Title")).toBeVisible();
  const o2 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(o2.sw).toBeLessThanOrEqual(o2.iw);
});
