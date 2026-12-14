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

/** Row facts the executing RPC also looks at. Only the roles that the RPC limits per row need them. */
export interface ApprovalFacts {
  userId: string;
  /** update_work_order_status: the work order named in the arguments (null = not found or not visible). */
  workOrder?: { assigned_to: unknown; reported_by: unknown } | null;
  /** update_room_status: the current status of the room named in the arguments (null = not found). */
  roomStatus?: string | null;
}

/** Roles the approver map names for the tool, narrowed to what the executing RPC accepts for these arguments.
 *  Mirror of SQL private.hotel_tool_approvers_for (supabase/migrations/20261220000003_phase10_review_fixes.sql).
 *   update_room_status        housekeeping only for status clean or inspected
 *   record_inventory_movement housekeeping only for reason usage */
export function approverRolesFor(tool: ToolDef, args: Record<string, unknown>): MemberRole[] {
  if (tool.kind !== "write") return [];
  return tool.approver_roles.filter((r) => {
    if (r === "housekeeping" && tool.name === "update_room_status") return args.status === "clean" || args.status === "inspected";
    if (r === "housekeeping" && tool.name === "record_inventory_movement") return args.reason === "usage";
    return true;
  });
}

/** True when `role` needs row facts (ownership or the room's current status) to be sure the RPC would accept it. */
export function needsApprovalFacts(tool: ToolDef, role: string): boolean {
  return (tool.name === "update_work_order_status" && (role === "front_desk" || role === "housekeeping")) || (tool.name === "update_room_status" && role === "housekeeping");
}

/**
 * May `role` approve this tool?
 *  - without `args` (tool list: no proposal exists yet) the per-tool map decides;
 *  - with `args` the argument-aware approvers decide (effective = tool map AND roles the RPC accepts for these args);
 *  - roles the RPC limits per row (front_desk and housekeeping on work orders: only their own; housekeeping on rooms:
 *    dirty to clean and clean to inspected only) additionally need `facts`; without facts they are NOT offered approval.
 * This only drives what the UI offers. The database re-checks everything when the proposal is approved and executed.
 */
export function canApprove(tool: ToolDef, role: string, args?: Record<string, unknown>, facts?: ApprovalFacts): boolean {
  if (tool.kind !== "write") return false;
  if (!args) return (tool.approver_roles as string[]).includes(role);
  if (!(approverRolesFor(tool, args) as string[]).includes(role)) return false;
  if (!needsApprovalFacts(tool, role)) return true;
  if (!facts) return false;
  if (tool.name === "update_work_order_status") {
    return !!facts.workOrder && (facts.workOrder.assigned_to === facts.userId || facts.workOrder.reported_by === facts.userId);
  }
  // update_room_status, housekeeping
  return (facts.roomStatus === "dirty" && args.status === "clean") || (facts.roomStatus === "clean" && args.status === "inspected");
}

/**
 * May this user reject a PENDING proposal? Mirror of SQL private.reject_hotel_proposal_impl (Vera F3):
 * the creator, an owner or manager, or anyone who could approve this exact proposal (tool, arguments and row facts).
 * Pass the result of canApprove for `approvable`. Drives the UI only; the database decides again.
 */
export function canReject(role: string, userId: string, createdBy: unknown, approvable: boolean): boolean {
  return (typeof createdBy === "string" && createdBy === userId) || role === "owner" || role === "manager" || approvable;
}
