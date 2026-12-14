import { expect, test, type Page } from "@playwright/test";

/*
 * PWA tests (real Chromium, real built app via vite preview, nothing mocked except one fake
 * Supabase origin answered through page.route). Service workers are explicitly allowed here;
 * every other spec keeps them blocked. Run: npx playwright test -c playwright.pwa.config.ts
 * iOS Safari/WebKit is NOT covered (WebKit is not installed).
 */
test.use({ serviceWorkers: "allow" });

async function waitForControl(page: Page) {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // first load is uncontrolled; the reload is controlled
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

const cachedUrls = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const key of await caches.keys()) for (const r of await (await caches.open(key)).keys()) out.push(new URL(r.url).pathname + "|" + new URL(r.url).origin);
    return out;
  });

test("manifest is linked, served as manifest JSON and installable", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/apple-touch-icon.png");
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: "HotelSync", start_url: "/dashboard", scope: "/", display: "standalone", id: "/" });
  expect(m.theme_color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(m.icons.some((i: { purpose: string }) => i.purpose === "maskable")).toBe(true);
  for (const icon of m.icons) {
    const r = await request.get(icon.src);
    expect(r.ok(), icon.src).toBe(true);
    expect(r.headers()["content-type"]).toContain("image/png");
  }
  expect((await request.get("/apple-touch-icon.png")).ok()).toBe(true);
  // Chromium's own installability verdict, when exposed through CDP.
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
});

test("service worker registers and controls the page after reload", async ({ page }) => {
  await waitForControl(page);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope);
  expect(scope).toBe(new URL(page.url()).origin + "/");
  const names = await page.evaluate(() => caches.keys());
  expect(names.length).toBeGreaterThan(0);
  expect(names.every((n) => n.startsWith("hotelsync-"))).toBe(true);
});

test("offline: / and /dashboard show the cached app shell", async ({ page, context }) => {
  await waitForControl(page);
  await context.setOffline(true);
  for (const path of ["/", "/dashboard"]) {
    const res = await page.goto(path);
    expect(res?.ok(), path).toBe(true);
    await expect(page.locator("#root")).toBeAttached();
    await expect(page).toHaveTitle("HotelSync");
  }
  await context.setOffline(false);
});

test("offline: falls back to offline.html when the shell is not cached", async ({ page, context }) => {
  await waitForControl(page);
  await page.evaluate(async () => {
    for (const key of await caches.keys()) await (await caches.open(key)).delete("/index.html");
  });
  await context.setOffline(true);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Try again" })).toBeVisible();
  await context.setOffline(false);
});

test("API, Supabase, authorized and non-GET requests never enter any cache", async ({ page }) => {
  await page.route("https://fake-project.supabase.co/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"secret":"guest"}' }));
  await waitForControl(page);
  await page.evaluate(async () => {
    await fetch("/api/health").catch(() => undefined);
    await fetch("/api/me", { headers: { Authorization: "Bearer test-token" } }).catch(() => undefined);
    await fetch("/.netlify/functions/anything").catch(() => undefined);
    await fetch("https://fake-project.supabase.co/rest/v1/rooms", { headers: { apikey: "pk" } }).catch(() => undefined);
    await fetch("https://fake-project.supabase.co/auth/v1/user", { headers: { Authorization: "Bearer test-token" } }).catch(() => undefined);
    await fetch("/assets/x.js", { headers: { Authorization: "Bearer test-token" } }).catch(() => undefined);
    await fetch("/assets/y.js", { method: "POST", body: "{}" }).catch(() => undefined);
  });
  const urls = await cachedUrls(page);
  expect(urls.length).toBeGreaterThan(0); // the shell is cached, so the check below is meaningful
  for (const u of urls) {
    expect(u).not.toMatch(/^\/api(\/|\|)/);
    expect(u).not.toContain("/.netlify/");
    expect(u).not.toContain("supabase.co"); // the API origin; the hashed /assets/vendor-supabase-*.js library chunk is a normal static asset
    expect(u).not.toMatch(/\/(rest|auth)\/v1\//);
    expect(u).not.toMatch(/^\/assets\/(x|y)\.js/);
  }
});

test("hashed /assets are cached at runtime (cache-first)", async ({ page }) => {
  await waitForControl(page);
  await page.reload();
  const urls = await cachedUrls(page);
  expect(urls.some((u) => u.startsWith("/assets/") && u.endsWith(".js|" + new URL(page.url()).origin))).toBe(true);
});

test("old hotelsync-* caches are removed on activation (other caches untouched)", async ({ page }) => {
  await waitForControl(page);
  await page.evaluate(async () => {
    await caches.open("hotelsync-shell-v0"); // simulate a stale cache from a previous version
    await caches.open("someone-elses-cache");
  });
  // Unregister, reload to get a fresh install/activate cycle.
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.unregister());
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain("hotelsync-shell-v0");
  expect(await page.evaluate(() => caches.keys())).toContain("someone-elses-cache"); // only our prefix is touched
});
