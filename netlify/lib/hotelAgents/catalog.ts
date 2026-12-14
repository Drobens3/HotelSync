// Typed access to the generated Team B catalog (scripts/build_hotel_agent_registry.mjs -> netlify/generated/hotel-agents.json).
import data from "../../generated/hotel-agents.json" with { type: "json" };

export type MemberRole = "owner" | "manager" | "front_desk" | "housekeeping" | "accountant" | "viewer";

export interface JsonSchemaProp {
  type: "string" | "integer" | "number" | "boolean";
  format?: "uuid" | "date";
  enum?: string[];
  description?: string;
}
export interface ToolDef {
  name: string;
  kind: "read" | "write";
  description: string;
  input_schema: { type: "object"; properties: Record<string, JsonSchemaProp>; required: string[]; additionalProperties: false };
  strict: boolean;
  roles: MemberRole[];
  approver_roles: MemberRole[];
  requires_approval: boolean;
  exposes_pii: boolean;
  risk: string;
  rpc: string | null;
  rpc_args: Record<string, unknown> | null;
  server_validation: Record<string, unknown>;
  runtime_filters: string[];
}
export interface AgentDef {
  id: string;
  name: string;
  title: string;
  personality: string;
  purpose: string;
  model_alias: string;
  model_id: string;
  allowed_roles: MemberRole[];
  tools: string[];
  approval_required_tools: string[];
  status: string;
  status_note: string;
  max_output_tokens: number;
  daily_budget_share: number;
  prompt: string;
}

const agents = (data as unknown as { agents: AgentDef[] }).agents;
const tools = (data as unknown as { tools: Record<string, ToolDef> }).tools;

/** Never agent tools, whatever a catalog file says (ADR / Ellis: adjustments and refunds are human-only). */
export const NEVER_AGENT_TOOLS: ReadonlySet<string> = new Set(["adjust_folio", "record_refund"]);

export const listAgents = (): AgentDef[] => agents;
export function getAgent(id: unknown): AgentDef | undefined {
  return typeof id === "string" ? agents.find((a) => a.id === id) : undefined;
}
export function getTool(name: unknown): ToolDef | undefined {
  if (typeof name !== "string" || NEVER_AGENT_TOOLS.has(name) || !Object.hasOwn(tools, name)) return undefined;
  return tools[name];
}
export const canUseAgent = (agent: AgentDef, role: string): boolean => (agent.allowed_roles as string[]).includes(role);

/** Tools offered to the model: agent.tools ∩ tool.roles ∋ role. Anything else is refused server-side too. */
export function toolsFor(agent: AgentDef, role: string): ToolDef[] {
  if (!canUseAgent(agent, role)) return [];
  const out: ToolDef[] = [];
  for (const n of agent.tools) {
    const t = getTool(n);
    if (t && (t.roles as string[]).includes(role)) out.push(t);
  }
  return out;
}
/** Wire format for the Claude API: ONLY these keys are ever sent (Atlas's note, docs/AI_AGENTS.md). */
export const wireTool = (t: ToolDef) => ({ name: t.name, description: t.description, input_schema: t.input_schema, strict: t.strict });

export const canApprove = (tool: ToolDef, role: string): boolean => tool.kind === "write" && (tool.approver_roles as string[]).includes(role);
