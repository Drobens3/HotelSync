// Path allow-list for Development Agent Console proposals (ADR-006). Ported from
// knowledge/security-engineer/examples/03-path-allowlist/allowlist.mjs (Vera), with two extra DENY rules
// (docs/evidence/** and SECURITY.md). This file itself matches /allowlist/i, so no proposal can edit it.
// Checked when a proposal is created, again before approval, and again right before the commit.
// Any change to this file needs Vera's review.
import { posix } from "node:path";

export const ALLOW: readonly RegExp[] = [
  /^src\/components\/(dashboard|marketing|weather)\/[\w.-]+\.tsx$/,
  /^docs\/[\w./-]+\.md$/,
  /^public\/content\/[\w./-]+\.(md|json)$/,
];

export const DENY: readonly RegExp[] = [
  /^\.github\//,
  /^\.claude\//,
  /^netlify\//,
  /^netlify\.toml$/,
  /^supabase\//,
  /(^|\/)\.env/,
  /^package(-lock)?\.json$/,
  /(^|\/)auth/i,
  /allowlist/i,
  /^scripts\//,
  /^docs\/evidence\//,
  /(^|\/)SECURITY\.md$/i,
  // Test and spec files run on developers' machines under `npm test`, never only in a browser (Vera F8).
  /\.(test|spec|stories)\.[cm]?[jt]sx?$/i,
  /(^|\/)__(tests|mocks)__\//,
];

export type PathVerdict = "ok" | "invalid" | "invalid_chars" | "absolute" | "traversal_or_not_normalized" | "denied" | "not_allowlisted";

export function validatePath(p: unknown): PathVerdict {
  if (typeof p !== "string" || p.length === 0 || p.length > 200) return "invalid";
  if (p.includes("\0") || p.includes("\\")) return "invalid_chars";
  if (p.startsWith("/")) return "absolute";
  const norm = posix.normalize(p);
  if (norm !== p || norm.split("/").includes("..") || norm.startsWith(".")) return "traversal_or_not_normalized";
  if (DENY.some((rx) => rx.test(norm))) return "denied";
  if (!ALLOW.some((rx) => rx.test(norm))) return "not_allowlisted";
  return "ok";
}

/** Human-readable allow-list summary for prompts and the UI. */
export const ALLOWLIST_SUMMARY = [
  "src/components/dashboard/*.tsx, src/components/marketing/*.tsx, src/components/weather/*.tsx",
  "docs/**/*.md (except docs/evidence/** and SECURITY.md)",
  "public/content/**/*.md and *.json",
];
