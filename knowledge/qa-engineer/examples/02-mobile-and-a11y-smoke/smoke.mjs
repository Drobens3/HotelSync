// Mobile layout + automated accessibility scan with axe-core (real axe engine injected into Chromium).
import fs from "node:fs";
import { loadPlaywright } from "../../../_shared/static-server.mjs";
const { chromium, devices } = await loadPlaywright();
const axeSource = fs.readFileSync(process.env.AXE_PATH, "utf8");
const page_html = (variant) => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Arrivals</title>
<style>body{margin:0;font:16px system-ui;background:#F8FAFC;color:#0F172A}main{padding:16px}table{width:100%;border-collapse:collapse}
.teal{color:#14B8A6}.ok{color:#0F766E}</style></head><body><main><h1>Today's arrivals</h1>
<table><caption>3 arrivals</caption><thead><tr><th scope="col">Guest</th><th scope="col">Room</th></tr></thead>
<tbody><tr><td>Ada Example</td><td>1204</td></tr></tbody></table>
${variant === "bad" ? '<p class="teal">Ready</p><input placeholder="Search"><img src="x.png">' : '<p class="ok">Ready</p><label>Search <input></label>'}
</main></body></html>`;
const browser = await chromium.launch();
for (const [device, variant] of [["Pixel 7", "good"], ["iPhone 13", "good"], ["Pixel 7", "bad"]]) {
  const { defaultBrowserType, ...d } = devices[device];
  const page = await (await browser.newContext(d)).newPage();
  await page.setContent(page_html(variant));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(() => window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] }));
  console.log(`${device} [${variant}] viewport=${d.viewport.width}px horizontalOverflow=${overflow} axeViolations=${res.violations.length}` +
    res.violations.map((v) => `\n   - ${v.id} (${v.impact}): ${v.help}`).join(""));
}
await browser.close();
