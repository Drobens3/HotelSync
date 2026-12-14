// Measure interactive element sizes on an iPhone-sized viewport (Chromium emulation). HIG: >= 44x44 pt.
import path from "node:path";
import { serve, loadPlaywright } from "../../../_shared/static-server.mjs";
const { chromium, devices } = await loadPlaywright();
const site = await serve(path.dirname(new URL(import.meta.url).pathname));
const browser = await chromium.launch();
const { defaultBrowserType, ...iphone } = devices["iPhone 13"];
const page = await (await browser.newContext(iphone)).newPage();
await page.goto(site.url + "/page.html");
const rows = await page.$$eval("a, button, input, [role=button]", (els) => els.map((e) => {
  const r = e.getBoundingClientRect(); return { el: e.tagName.toLowerCase(), name: e.getAttribute("aria-label") || e.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) };
}));
let fails = 0;
for (const r of rows) { const ok = r.w >= 44 && r.h >= 44; fails += !ok; console.log(`${ok ? "OK  " : "FAIL"} ${r.el.padEnd(6)} ${JSON.stringify(r.name).padEnd(18)} ${r.w}x${r.h}`); }
console.log(`${rows.length - fails}/${rows.length} targets meet 44x44 (viewport ${iphone.viewport.width}x${iphone.viewport.height}, defaultBrowserType ${defaultBrowserType} replaced by chromium)`);
await browser.close(); site.close();
