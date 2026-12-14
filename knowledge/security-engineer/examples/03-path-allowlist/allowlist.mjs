// Validate file paths in an AI code-change proposal BEFORE any GitHub API call.
import assert from "node:assert/strict";
import path from "node:path/posix";

export const ALLOW = [/^src\/components\/(dashboard|marketing|weather)\/[\w.-]+\.tsx$/, /^src\/pages\/(HowItWorks|Resources)\.tsx$/, /^docs\/[\w./-]+\.md$/, /^public\/content\/[\w./-]+\.(md|json)$/];
export const DENY = [/^\.github\//, /^\.claude\//, /^netlify\//, /^netlify\.toml$/, /^supabase\//, /(^|\/)\.env/, /^package(-lock)?\.json$/, /(^|\/)auth/i, /allowlist/i, /^scripts\//];

export function validatePath(p) {
  if (typeof p !== "string" || p.length === 0 || p.length > 200) return "invalid";
  if (p.includes("\0") || p.includes("\\")) return "invalid_chars";
  if (p.startsWith("/")) return "absolute";
  const norm = path.normalize(p);
  if (norm !== p || norm.split("/").includes("..") || norm.startsWith(".")) return "traversal_or_not_normalized";
  if (DENY.some((rx) => rx.test(norm))) return "denied";
  if (!ALLOW.some((rx) => rx.test(norm))) return "not_allowlisted";
  return "ok";
}

const cases = {
  "src/components/weather/WeatherCard.tsx": "ok",
  "docs/how-it-works.md": "ok",
  "../etc/passwd": "traversal_or_not_normalized",
  "src/components/weather/../../../netlify.toml": "traversal_or_not_normalized",
  "/etc/passwd": "absolute",
  ".github/workflows/deploy.yml": "traversal_or_not_normalized",
  "netlify/functions/dev-approve.mts": "denied",
  "supabase/migrations/0002.sql": "denied",
  "src/components/dashboard/AuthGate.tsx": "denied",
  "src/lib/proposal-allowlist.ts": "denied",
  "src/services/payments.ts": "not_allowlisted",
  "docs\\..\\secrets.md": "invalid_chars",
};
for (const [p, want] of Object.entries(cases)) {
  const got = validatePath(p);
  assert.equal(got, want, p);
  console.log(`PASS ${JSON.stringify(p)} -> ${got}`);
}
console.log(`all ${Object.keys(cases).length} path cases passed`);
