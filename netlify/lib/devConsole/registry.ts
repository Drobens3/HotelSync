// Reads the generated registry (scripts/build_dev_agent_registry.mjs → netlify/generated/dev-agents.json).
// ADR-004: functions read only the generated file, never .claude/agents at runtime.
import registry from "../../generated/dev-agents.json" with { type: "json" };
import { MODEL_IDS, type ModelAlias } from "./models.ts";

export interface DevAgent {
  id: string;
  name: string;
  title: string;
  description: string;
  model_alias: string;
  model: string;
  skills: string[];
  body_sha256: string;
  system_prompt: string;
  knowledge_pack: string;
  knowledge_truncated: boolean;
}

const agents = (registry as { agents: DevAgent[] }).agents;

export function listAgents(): DevAgent[] {
  return agents;
}

export function getAgent(id: unknown): DevAgent | undefined {
  if (typeof id !== "string") return undefined;
  const a = agents.find((x) => x.id === id);
  // The model id is re-derived from the alias here, so a hand-edited registry cannot pick another model.
  if (!a || !(a.model_alias in MODEL_IDS)) return undefined;
  return { ...a, model: MODEL_IDS[a.model_alias as ModelAlias] };
}

/** Public view: no prompts or knowledge text. */
export function publicAgent(a: DevAgent) {
  return {
    id: a.id,
    name: a.name,
    title: a.title,
    description: a.description,
    model_alias: a.model_alias,
    model: MODEL_IDS[a.model_alias as ModelAlias] ?? null,
    skills: a.skills,
    body_sha256: a.body_sha256,
    knowledge_truncated: a.knowledge_truncated,
  };
}
