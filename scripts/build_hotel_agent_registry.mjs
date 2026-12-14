#!/usr/bin/env node
// Builds netlify/generated/hotel-agents.json from hotel-agents/{registry.json,tools.json,prompts/*.md}
// (Team B runtime catalog; ADR-003/005). Functions import only this generated file, so no filesystem
// access is needed at runtime and the prompt text that was reviewed is exactly what is sent.
//   node scripts/build_hotel_agent_registry.mjs           write the file
//   node scripts/build_hotel_agent_registry.mjs --check   exit 1 if the committed file is stale
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "netlify/generated/hotel-agents.json");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const registry = JSON.parse(read("hotel-agents/registry.json"));
const tools = JSON.parse(read("hotel-agents/tools.json"));

// Hard stops: names that must never reach an agent, whatever the catalog says.
const NEVER = new Set(["adjust_folio", "record_refund"]);
for (const t of tools.tools) if (NEVER.has(t.name)) throw new Error(`tool ${t.name} must not be an agent tool`);

const out = {
  generated_by: "scripts/build_hotel_agent_registry.mjs",
  note: "GENERATED FILE. Do not edit by hand; run `node scripts/build_hotel_agent_registry.mjs`.",
  model_map: registry.model_map,
  daily_budget_share_total: registry.agents.reduce((s, a) => s + a.daily_budget_share, 0),
  agents: registry.agents.map((a) => ({
    id: a.id,
    name: a.name,
    title: a.title,
    personality: a.personality,
    purpose: a.purpose,
    model_alias: a.model_alias,
    model_id: a.model_id,
    allowed_roles: a.allowed_roles,
    tools: a.tools ?? [],
    approval_required_tools: a.approval_required_tools ?? [],
    status: a.status,
    status_note: a.status_note,
    max_output_tokens: a.max_output_tokens,
    daily_budget_share: a.daily_budget_share,
    prompt: read(a.prompt_file),
  })),
  tools: Object.fromEntries(
    tools.tools.map((t) => [
      t.name,
      {
        name: t.name,
        kind: t.kind,
        description: t.description,
        input_schema: t.input_schema,
        strict: t.strict,
        roles: t.roles,
        approver_roles: t.approver_roles,
        requires_approval: t.requires_approval,
        exposes_pii: t.exposes_pii,
        risk: t.risk,
        rpc: t.rpc ?? null,
        rpc_args: t.rpc_args ?? null,
        server_validation: t.server_validation ?? {},
        runtime_filters: t.runtime_filters ?? [],
      },
    ]),
  ),
};
const text = JSON.stringify(out, null, 2) + "\n";

if (process.argv.includes("--check")) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
  if (cur !== text) {
    console.error("hotel agent registry is STALE: run `node scripts/build_hotel_agent_registry.mjs`");
    process.exit(1);
  }
  console.log("hotel agent registry is up to date");
} else {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${path.relative(root, OUT)} (${out.agents.length} agents, ${Object.keys(out.tools).length} tools)`);
}
