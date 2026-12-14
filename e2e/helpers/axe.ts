import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

/** axe-core is a pinned devDependency; AXE_PATH can override it. Tests skip only if no copy is found. */
const CANDIDATES = [
  process.env.AXE_PATH ?? "",
  path.resolve("node_modules/axe-core/axe.min.js"),
  "/tmp/hotelsync-axe-cache/node_modules/axe-core/axe.min.js", // knowledge/qa-engineer/examples/02 cache
  path.resolve("frontend/node_modules/axe-core/axe.min.js"), // legacy prototype
].filter(Boolean);

export const axePath = CANDIDATES.find((p) => fs.existsSync(p));

export interface AxeViolation { id: string; impact: string | null; help: string; nodes: { target: unknown }[] }

export async function runAxe(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ content: fs.readFileSync(axePath!, "utf8") });
  return page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await (window as any).axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return r.violations.map((v: any) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n: any) => ({ target: n.target })) }));
  });
}
