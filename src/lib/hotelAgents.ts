import { supabase } from "./supabase";

/** Client for the hotel operations agents API (`/api/hotel-agents*`). All AI calls run server-side. */

export class HotelAgentsError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface HotelAgentTool {
  name: string;
  kind: string;
  requires_approval: boolean;
  can_approve: boolean;
}

export interface HotelAgent {
  id: string;
  name: string;
  title: string;
  personality: string;
  purpose: string;
  model: string;
  status: string;
  status_note?: string | null;
  tools: HotelAgentTool[];
}

export interface HotelAgentList {
  role: string;
  ai_configured: boolean;
  ai_disabled_reason?: "live_ai_disabled" | "missing_api_key" | "missing_signing_secret" | null;
  budget_cents: number;
  spent_today_micro_usd: number;
  budget_exceeded: boolean;
  agents: HotelAgent[];
  unavailable_agents: { id: string; name: string; title: string; reason: string }[];
}

export interface HotelProposal {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  args_sha256: string;
  summary: string;
  status: string;
  expires_at: string;
  agent_id: string;
  conversation_id: string | null;
  created_at: string;
  decided_at?: string | null;
  result?: unknown;
  approver_roles?: string[];
  can_approve?: boolean;
  /** Pending, and the caller is the creator, an owner/manager or an eligible approver (server-computed). */
  can_reject?: boolean;
}

export interface HotelChatResult {
  conversation_id: string;
  agent_id: string;
  reply: string;
  proposals: HotelProposal[];
  tool_calls: { name: string; ok?: boolean }[];
  stop_reason: string | null;
  budget_stopped: boolean;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new HotelAgentsError(401, "unauthorized", "Sign in required");
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new HotelAgentsError(0, "network_error", "Cannot reach the server. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!res.ok) throw new HotelAgentsError(res.status, json?.error?.code ?? "error", json?.error?.message ?? `Request failed (HTTP ${res.status})`);
  return json as T;
}

const q = encodeURIComponent;

export const hotelAgentsApi = {
  list: (orgId: string) => call<HotelAgentList>(`/api/hotel-agents?organization_id=${q(orgId)}`),
  chat: (body: { organization_id: string; property_id: string; agent_id: string; message: string; conversation_id?: string; guest_message?: string }) =>
    call<HotelChatResult>("/api/hotel-agents/chat", { method: "POST", body }),
  proposals: (orgId: string) => call<{ proposals: HotelProposal[] }>(`/api/hotel-agents/proposals?organization_id=${q(orgId)}`),
  approve: (id: string, sha256: string) => call<{ proposal: HotelProposal; outcome: unknown }>(`/api/hotel-agents/proposals/${q(id)}/approve`, { method: "POST", body: { sha256 } }),
  reject: (id: string) => call<{ proposal: HotelProposal }>(`/api/hotel-agents/proposals/${q(id)}/reject`, { method: "POST", body: {} }),
};
