#!/usr/bin/env node
// Builds netlify/generated/dev-agents.json from .claude/agents/*.md (ADR-004, ADR-005).
// Owner: Nova (agent-console-engineer). Review: Vera (security), Atlas (agent file format).
//
// For every development agent it records: id, personal name, title, description, model alias,
// mapped Claude API model id, tools, skills, a SHA-256 of the body, the body itself (used as the
// system prompt by /api/dev-agents/chat) and a bounded "knowledge pack" made of the agent's
// knowledge README plus the SKILL.md of every assigned skill.
//
// Knowledge pack bounds (documented in docs/AGENT_CONSOLE.md):
//   - each source file is cut to PER_FILE_CHARS characters,
//   - the whole pack is cut to PACK_CHARS characters,
//   - every cut is marked in the text with "[truncated: N of M characters kept]" and recorded in
//     `knowledge_truncated` / `knowledge_sources[].truncated`, so the truncation is never silent.
//
// Usage:
//   node scripts/build_dev_agent_registry.mjs           write the registry
//   node scripts/build_dev_agent_registry.mjs --check   exit 1 if the committed registry is stale
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(root, "netlify/generated/dev-agents.json");

// ADR-005 / docs/research/claude-api.md (verified 2026-12-14). Keep in sync with netlify/lib/devConsole/models.ts.
export const MODEL_IDS = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
export const PER_FILE_CHARS = 6000;
export const PACK_CHARS = 24000;
const MAX_BODY_CHARS = 20000;

const sha256 = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

function parseFrontmatter(raw, file) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing YAML frontmatter`);
  const fm = {};
  let key = null;
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) {
      key = kv[1];
      const v = kv[2];
      fm[key] = v === "" ? [] : v.startsWith('"') ? JSON.parse(v) : v;
    } else if (line.trim().startsWith("- ") && key && Array.isArray(fm[key])) {
      fm[key].push(line.trim().slice(2).trim());
    }
  }
  return { fm, body: m[2] };
}

function clip(text, max) {
  if (text.length <= max) return { text, truncated: false };
  return { text: `${text.slice(0, max)}\n[truncated: ${max} of ${text.length} characters kept]`, truncated: true };
}

function buildPack(id, skills) {
  const sources = [];
  const parts = [];
  const add = (rel) => {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) throw new Error(`${id}: missing knowledge source ${rel}`);
    const raw = fs.readFileSync(abs, "utf8");
    const { text, truncated } = clip(raw, PER_FILE_CHARS);
    sources.push({ path: rel, chars: raw.length, truncated });
    parts.push(`<knowledge file="${rel}">\n${text}\n</knowledge>`);
  };
  add(`knowledge/${id}/README.md`);
  for (const s of skills) add(`.claude/skills/${s}/SKILL.md`);
  const joined = parts.join("\n\n");
  const pack = clip(joined, PACK_CHARS);
  return { knowledge_pack: pack.text, knowledge_truncated: pack.truncated || sources.some((s) => s.truncated), knowledge_sources: sources };
}

export function buildRegistry() {
  const dir = path.join(root, ".claude/agents");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const agents = [];
  const seen = new Set();
  for (const f of files) {
    const rel = `.claude/agents/${f}`;
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    const { fm, body } = parseFrontmatter(raw, rel);
    const id = fm.name;
    if (typeof id !== "string" || !/^[a-z][a-z0-9-]{1,63}$/.test(id)) throw new Error(`${rel}: invalid name`);
    if (`${id}.md` !== f) throw new Error(`${rel}: name ${id} does not match file name`);
    if (seen.has(id)) throw new Error(`${rel}: duplicate id ${id}`);
    seen.add(id);
    if (!(fm.model in MODEL_IDS)) throw new Error(`${rel}: unknown model alias ${fm.model}`);
    if (typeof fm.description !== "string" || fm.description.length < 10) throw new Error(`${rel}: description missing`);
    const skills = Array.isArray(fm.skills) ? fm.skills : [];
    for (const s of skills) if (!/^[a-z0-9-]+$/.test(s)) throw new Error(`${rel}: bad skill ${s}`);
    const tools = typeof fm.tools === "string" ? fm.tools.split(",").map((t) => t.trim()).filter(Boolean) : [];
    // "# Quinn — QA Engineer" → personal name + title
    const heading = body.match(/^#\s+(.+?)\s+—\s+(.+)$/m);
    if (!heading) throw new Error(`${rel}: missing "# Name — Title" heading`);
    if (body.length > MAX_BODY_CHARS) throw new Error(`${rel}: body longer than ${MAX_BODY_CHARS} characters`);
    agents.push({
      id,
      name: heading[1].trim(),
      title: heading[2].trim(),
      description: fm.description,
      model_alias: fm.model,
      model: MODEL_IDS[fm.model],
      claude_code_tools: tools,
      skills,
      source: rel,
      body_sha256: sha256(body),
      system_prompt: body.trim(),
      ...buildPack(id, skills),
    });
  }
  if (agents.length === 0) throw new Error("no agents found");
  return {
    generated_by: "scripts/build_dev_agent_registry.mjs",
    note: "GENERATED FILE. Do not edit by hand; run `node scripts/build_dev_agent_registry.mjs`.",
    limits: { per_file_chars: PER_FILE_CHARS, pack_chars: PACK_CHARS },
    model_ids: MODEL_IDS,
    agents,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const text = `${JSON.stringify(buildRegistry(), null, 2)}\n`;
  if (process.argv.includes("--check")) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
    if (current !== text) {
      console.error("dev agent registry is STALE: run `node scripts/build_dev_agent_registry.mjs`");
      process.exit(1);
    }
    console.log("dev agent registry is up to date");
  } else {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, text);
    const reg = JSON.parse(text);
    const truncated = reg.agents.filter((a) => a.knowledge_truncated).map((a) => a.id);
    console.log(`wrote ${path.relative(root, OUT)}: ${reg.agents.length} agents, ${text.length} bytes; knowledge truncated for: ${truncated.join(", ") || "none"}`);
  }
}
