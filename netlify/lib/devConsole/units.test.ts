// @vitest-environment node
// Pure-logic tests: allow-list (Vera's 12 cases + additions), canonical hashing, diff, cost.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { validatePath } from "../allowlist.ts";
import { buildCanonical, parseCanonical, sha256Hex, validateProposalInput } from "./proposal.ts";
import { unifiedDiff } from "./diff.ts";
import { costMicroUsd } from "./models.ts";
import { findSecrets } from "./secrets.ts";

describe("allow-list (ported from knowledge/security-engineer/examples/03-path-allowlist)", () => {
  const cases: Record<string, string> = {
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
    // additions
    "docs/evidence/interviews/03-security-engineer-vera.md": "denied",
    "docs/SECURITY.md": "denied",
    "netlify/lib/allowlist.ts": "denied",
    "package.json": "denied",
    "public/content/faq.json": "ok",
    "src/components/weather/./WeatherCard.tsx": "traversal_or_not_normalized",
  };
  for (const [p, want] of Object.entries(cases)) it(`${JSON.stringify(p)} → ${want}`, () => expect(validatePath(p)).toBe(want));
});

describe("canonical payload + hash", () => {
  const p = {
    agent_id: "qa-engineer",
    base_commit_sha: "a".repeat(40),
    title: "T",
    summary: "S",
    files: [
      { path: "docs/b.md", action: "create" as const, content: "b\n", base_sha: null },
      { path: "docs/a.md", action: "update" as const, content: "ä\n", base_sha: "b".repeat(40) },
    ],
  };
  it("is deterministic regardless of key/file order and round-trips", () => {
    const a = buildCanonical(p);
    const b = buildCanonical({ ...p, files: [...p.files].reverse() });
    expect(a).toBe(b);
    expect(a.indexOf("docs/a.md")).toBeLessThan(a.indexOf("docs/b.md"));
    expect(parseCanonical(a)).toEqual({ ...p, files: [p.files[1], p.files[0]] });
    expect(sha256Hex(a)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("any change of content changes the hash", () => {
    const changed = { ...p, files: [{ ...p.files[0], content: "c\n" }, p.files[1]] };
    expect(sha256Hex(buildCanonical(changed))).not.toBe(sha256Hex(buildCanonical(p)));
  });
  it("non-canonical text is refused", () => {
    expect(() => parseCanonical(JSON.stringify(p, null, 2))).toThrow();
  });
});

describe("validateProposalInput", () => {
  const good = { summary: "s", rationale: "r", files: [{ path: "docs/x.md", action: "create", content: "x" }] };
  it("accepts a valid proposal", () => expect(validateProposalInput(good)).toEqual([]));
  it("rejects too many files, oversize files, duplicates", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ path: `docs/f${i}.md`, action: "create", content: "x" }));
    expect(validateProposalInput({ ...good, files: six })).toContain("too many files");
    expect(validateProposalInput({ ...good, files: [{ path: "docs/x.md", action: "create", content: "x".repeat(100_001) }] })).toContain("files[0] too large");
    expect(validateProposalInput({ ...good, files: [good.files[0], good.files[0]] })).toContain("duplicate path docs/x.md");
  });
  it("secret patterns are detected without echoing the secret", () => {
    const pat = ["ghp", "_"].join("") + "a".repeat(36);
    expect(findSecrets(`token=${pat}`)).toEqual(["github_classic_pat"]);
    expect(validateProposalInput({ ...good, files: [{ path: "docs/x.md", action: "create", content: pat }] }).join(" ")).not.toContain(pat);
  });
});

describe("unifiedDiff", () => {
  it("marks removed and added lines with - and + and keeps context", () => {
    const d = unifiedDiff("a\nb\nc\n", "a\nB\nc\n", "docs/x.md");
    expect(d).toBe("--- a/docs/x.md\n+++ b/docs/x.md\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n");
  });
  it("create diffs against /dev/null", () => {
    expect(unifiedDiff(null, "x\ny\n", "docs/n.md")).toBe("--- /dev/null\n+++ b/docs/n.md\n@@ -0,0 +1,2 @@\n+x\n+y\n");
  });
  it("identical content → empty diff", () => expect(unifiedDiff("a\n", "a\n", "docs/x.md")).toBe(""));
  it("separate hunks for distant changes", () => {
    const old = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n");
    const neu = old.replace("l1\n", "L1\n").replace("l18", "L18");
    expect(unifiedDiff(old, neu, "docs/x.md").match(/^@@/gm)).toHaveLength(2);
  });
});

describe("cost", () => {
  it("prices per ADR-005 models (micro-USD = tokens × $/MTok)", () => {
    expect(costMicroUsd("claude-opus-5-5", { input_tokens: 1000, output_tokens: 100 })).toBe(4000 + 2000);
    expect(costMicroUsd("claude-sonnet-5-5", { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 1000 })).toBe(2000 + 1000 + 200);
  });
});

describe("landing feature list (Vera F1)", () => {
  it("the data file is console-editable but the component that renders it is not", () => {
    expect(validatePath("public/content/landing-features.json")).toBe("ok");
    expect(validatePath("src/components/LandingFeatures.tsx")).toBe("not_allowlisted");
    expect(validatePath("src/routes/Landing.tsx")).toBe("not_allowlisted");
  });
});

describe("console-editable code never runs (Vera F8 / C4)", () => {
  it("test, spec and story files are denied even in allow-listed folders", () => {
    for (const p of ["src/components/marketing/Evil.test.tsx", "src/components/weather/x.spec.tsx", "src/components/dashboard/A.stories.tsx", "src/components/marketing/__tests__/A.tsx", "src/components/marketing/a.TEST.TSX"]) {
      expect(validatePath(p)).toBe("denied");
    }
    expect(validatePath("src/components/marketing/Example.tsx")).toBe("ok");
  });

  it("no file outside the allow-listed folders imports from them or globs over them", () => {
    const root = join(import.meta.dirname, "..", "..", "..");
    const editable = /components\/(dashboard|marketing|weather)(\/|["'`*{])/;
    const importLine = /(\bfrom\b|\bimport\s*\(|import\.meta\.glob|\brequire\s*\()/;
    const skipDirs = new Set(["node_modules", "dist", ".git", ".next", "coverage", "test-results", "playwright-report"]);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, e.name);
        const rel = relative(root, full).split("\\").join("/");
        if (e.isDirectory()) {
          if (!skipDirs.has(e.name)) walk(full);
        } else if (/\.(m?[jt]sx?|html)$/.test(e.name) && validatePath(rel) !== "ok" && rel !== "netlify/lib/devConsole/units.test.ts") {
          const lines = readFileSync(full, "utf8").split("\n");
          if (lines.some((l) => importLine.test(l) && editable.test(l))) offenders.push(rel);
        }
      }
    };
    // The legacy prototype apps (ADR-001) have their own, unrelated components folders and cannot import ours.
    for (const e of readdirSync(root, { withFileTypes: true })) {
      if (e.isDirectory() && !skipDirs.has(e.name) && !["frontend", "backend"].includes(e.name)) walk(join(root, e.name));
      else if (e.isFile() && /\.(m?[jt]sx?|html)$/.test(e.name) && readFileSync(join(root, e.name), "utf8").split("\n").some((l) => importLine.test(l) && editable.test(l))) offenders.push(e.name);
    }
    expect(offenders).toEqual([]);
  });

  it("vitest never collects tests from console-editable folders", () => {
    const cfg = readFileSync(join(import.meta.dirname, "..", "..", "..", "vite.config.ts"), "utf8");
    expect(cfg).toContain('"src/components/{dashboard,marketing,weather}/**"');
  });
});
