// Typed client for the Development Agent Console Functions (/api/dev-agents/*). Sends only the user's
// Supabase access token; every authorization decision is made on the server (super_admin re-checked per request).
import { supabase } from "./supabase";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface DevAgentSummary {
  id: string;
  name: string;
  title: string;
  description: string;
  model_alias: string;
  model: string | null;
  skills: string[];
}
export interface ConsoleConfig {
  ai_configured: boolean;
  /** Why live AI is unavailable (server-side gate, ADR-013); null when it is available. */
  ai_disabled_reason?: "live_ai_disabled" | "missing_api_key" | "missing_signing_secret" | null;
  github_configured: boolean;
  github_target: { owner: string; repo: string; branch: string } | null;
  deploy_status_configured: boolean;
  budget_cents: number;
  spent_today_micro_usd: number;
  budget_micro_usd: number;
}
export interface ProposalSummary {
  id: string;
  title: string;
  summary: string;
  proposal_sha256: string;
  expires_at: string;
  status: string;
  base_commit_sha: string | null;
  files?: { path: string; action: string; bytes: number; executable_code?: boolean }[];
}
export interface ProposalRecord extends ProposalSummary {
  agent_id: string;
  commit_sha: string | null;
  commit_url: string | null;
  failure_reason: string | null;
  deploy_state: string | null;
  deploy_url: string | null;
  created_at: string;
}
export interface ProposalDetail {
  proposal: ProposalRecord;
  files: { path: string; action: string; bytes: number; base_available: boolean; diff: string; executable_code?: boolean }[];
  validation: { ok: boolean; problems: string[] };
}
/** Mirrors netlify/lib/devConsole/codeSafety.ts isExecutableCode (UX hint only; the server decides). */
export const isExecutableCodePath = (path: string): boolean => /\.(tsx|ts|jsx|js|mjs|cjs|mts|cts)$/i.test(path);

export interface ChatResult {
  conversation_id: string;
  reply: string;
  proposal: ProposalSummary | null;
  proposal_rejected: { reasons: string[] } | null;
  usage: { input_tokens: number; output_tokens: number; cost_micro_usd: number };
  budget: { spent_micro_usd: number; budget_micro_usd: number };
}
export interface ApproveResult {
  status: "committed";
  commit_sha: string;
  commit_url: string;
  branch: string;
  deploy: { state: string; verified: boolean; message: string };
}
export interface DeployStatus {
  state: string;
  verified: boolean;
  message: string;
  deploy_url: string | null;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "unauthorized", "Sign in required");
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network_error", "Cannot reach the server. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? "error", json?.error?.message ?? `Request failed (HTTP ${res.status})`);
  return json as T;
}

export const devConsoleApi = {
  listAgents: () => call<{ agents: DevAgentSummary[]; config: ConsoleConfig }>("/api/dev-agents"),
  chat: (agent_id: string, message: string, conversation_id?: string) =>
    call<ChatResult>("/api/dev-agents/chat", { method: "POST", body: { agent_id, message, ...(conversation_id ? { conversation_id } : {}) } }),
  listProposals: () => call<{ proposals: ProposalRecord[] }>("/api/dev-agents/proposals"),
  getProposal: (id: string) => call<ProposalDetail>(`/api/dev-agents/proposals/${encodeURIComponent(id)}`),
  approve: (id: string, sha256: string) => call<ApproveResult>(`/api/dev-agents/proposals/${encodeURIComponent(id)}/approve`, { method: "POST", body: { sha256 } }),
  reject: (id: string) => call<{ status: string }>(`/api/dev-agents/proposals/${encodeURIComponent(id)}/reject`, { method: "POST", body: {} }),
  deployStatus: (id: string) => call<DeployStatus>(`/api/dev-agents/proposals/${encodeURIComponent(id)}/deploy`),
};
