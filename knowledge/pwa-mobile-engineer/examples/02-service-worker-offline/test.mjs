import assert from "node:assert/strict";
import path from "node:path";
import { serve, loadPlaywright } from "../../../_shared/static-server.mjs";
const { chromium, devices } = await loadPlaywright();
const site = await serve(path.join(path.dirname(new URL(import.meta.url).pathname), "site"), {
  "/api/folio": (req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.end('{"balance_minor":10668}'); },
});
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "allow" });
const page = await context.newPage();
await page.goto(site.url + "/");
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload(); // now controlled by the SW
assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller)); console.log("PASS service worker registered and controlling the page (Pixel 7 emulation, Chromium)");
await page.evaluate(() => fetch("/api/folio").then((r) => r.json()));
const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
assert.ok(!cached.some((p) => p.startsWith("/api/"))); console.log("PASS /api/* responses are not in Cache Storage. Cached:", cached);
await context.setOffline(true);
await page.waitForFunction(() => document.querySelector("#status").textContent === "offline");
console.log("PASS offline indicator shown:", await page.textContent("#status"));
const resp = await page.goto(site.url + "/about.html");
assert.equal(resp.fromServiceWorker(), true);
console.log("PASS uncached page offline → fallback:", JSON.stringify(await page.textContent("h1")));
const api = await page.evaluate(() => fetch("/api/folio").then(() => "unexpected success", (e) => "network error: " + e.message));
assert.match(api, /network error/); console.log("PASS API call offline fails honestly:", api);
await browser.close(); site.close();
