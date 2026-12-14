import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

/** Real screenshots of the running LOCAL app. Only written when DEMO_SCREENSHOTS=1 (normal runs never touch files). */
export const SHOTS_ON = process.env.DEMO_SCREENSHOTS === "1";
const DIR = path.resolve("docs/evidence/local-demo");

export async function shot(page: Page, name: string, opts: { fullPage?: boolean } = {}): Promise<void> {
  if (!SHOTS_ON) return;
  fs.mkdirSync(DIR, { recursive: true });
  // let fonts/layout settle; screenshots are of the real rendered page, never edited
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(DIR, `${name}.png`), fullPage: opts.fullPage ?? false, animations: "disabled" });
}
