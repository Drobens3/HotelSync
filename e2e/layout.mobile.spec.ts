import { expect, test } from "@playwright/test";
import { provisionUser } from "./helpers/users";

// Pixel 7 descriptor on CHROMIUM (WebKit/iPhone Safari not available here). REAL stack.
test("mobile layout: bottom tab bar, no sidebar, >=44x44 tap targets, no horizontal overflow", async ({ page }) => {
  test.setTimeout(120_000);
  await provisionUser(page, "Mobile");
  const vw = page.viewportSize()!.width;
  expect(vw).toBeLessThan(500);

  for (const route of ["/dashboard", "/rooms"]) {
    await page.goto(route);
    if (route === "/dashboard") await expect(page.getByTestId("kpi-occupancy")).toBeVisible();
    else await expect(page.getByTestId("room-count")).toBeVisible();

    await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
    const tabBar = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
    await expect(tabBar).toHaveCount(1);
    await expect(tabBar).toBeVisible();
    const box = (await tabBar.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(box.y + box.height).toBeGreaterThan(vh - 2); // pinned to the bottom

    const links = tabBar.getByRole("link");
    expect(await links.count()).toBeGreaterThanOrEqual(7); // owner: Dashboard, Front Desk, Reservations, Guests, Housekeeping, Rooms, Settings (+ Hotel Agents once built); bar scrolls sideways
    for (const link of await links.all()) {
      const b = (await link.boundingBox())!;
      const name = await link.innerText();
      expect(b.width, `${name} width`).toBeGreaterThanOrEqual(44);
      expect(b.height, `${name} height`).toBeGreaterThanOrEqual(44);
    }

    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(overflow.sw, `${route}: scrollWidth ${overflow.sw} vs viewport ${overflow.iw}`).toBeLessThanOrEqual(overflow.iw);
  }

  // header Sign out target size too
  const so = page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).first();
  const sb = (await so.boundingBox())!;
  expect(sb.height).toBeGreaterThanOrEqual(44);
  expect(sb.width).toBeGreaterThanOrEqual(44);

  // tab navigation actually works
  await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Rooms" }).click();
  await expect(page).toHaveURL(/\/rooms$/);
});
