// Persistence for the console, acting AS THE SIGNED-IN USER (publishable key + user JWT), so RLS and the
// definer RPCs in supabase/migrations/20261216000001_dev_agent_console.sql decide everything (ADR-011).
// Only dev_* tables, profiles and the dev rows of ai_usage are touched: never hotel or guest data.
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "../http.ts";
import { getUsageSigningSecret, reserveUsage, settleUsage, type ReserveResult } from "../aiGate.ts";

export type ProposalStatus = "pending" | "approved" | "rejected" | "committed" | "failed" | "stale" | "expired";

export interface ProposalRow {
  id: string;
  agent_id: string;
  conversation_id: string | null;
  title: string;
  summary: string;
  files: { path: string; action: "create" | "update"; content: string; base_sha: string | null }[];
  canonical_payload: string;
  proposal_sha256: string;
  base_commit_sha: string | null;
  status: ProposalStatus;
  expires_at: string;
  created_by: string;
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  commit_sha: string | null;
  commit_url: string | null;
  failure_reason: string | null;
  deploy_state: string | null;
  deploy_url: string | null;
}

export type ApproveResult = { ok: true; proposal: ProposalRow } | { ok: false; reason: "not_found" | "not_pending" | "expired" | "hash_mismatch"; status?: string };
export type RejectResult = { ok: true } | { ok: false; reason: "not_found" | "not_pending"; status?: string };

export interface DevStore {
  isSuperAdmin(userId: string): Promise<boolean>;
  spentTodayMicroUsd(): Promise<number>;
  /** Reserves the worst case of one call against the dev cap (in the database, before the call). */
  reserveUsage(r: { agent_id: string; model: string; max_cost_micro_usd: number; cap_micro_usd: number }): Promise<ReserveResult>;
  /** Settles a reservation with the real usage; false if it could not be recorded (the worst case then stays counted). */
  settleUsage(reservationId: string, u: { input_tokens: number; output_tokens: number; cost_micro_usd: number }): Promise<boolean>;
  createConversation(agentId: string, title: string): Promise<string>;
  getConversation(id: string): Promise<{ id: string; agent_id: string } | null>;
  listMessages(conversationId: string, limit: number): Promise<{ role: "user" | "assistant"; content: string }[]>;
  addMessage(conversationId: string, role: "user" | "assistant", content: string, proposalId?: string | null): Promise<void>;
  createProposal(conversationId: string | null, canonical: string): Promise<{ id: string; proposal_sha256: string; expires_at: string }>;
  getProposal(id: string): Promise<ProposalRow | null>;
  listProposals(limit: number): Promise<Omit<ProposalRow, "files" | "canonical_payload">[]>;
  approve(id: string, sha256: string): Promise<ApproveResult>;
  reject(id: string): Promise<RejectResult>;
  recordOutcome(id: string, status: "committed" | "failed" | "stale", o: { commit_sha?: string; commit_url?: string | null; failure?: string; deploy_state?: string }): Promise<void>;
  setDeployState(id: string, state: string, url: string | null): Promise<void>;
}

const LIST_COLUMNS =
  "id, agent_id, conversation_id, title, summary, proposal_sha256, base_commit_sha, status, expires_at, created_by, created_at, approved_by, approved_at, commit_sha, commit_url, failure_reason, deploy_state, deploy_url";

function dbFail(what: string, err: { code?: string; message?: string }): never {
  // Fixed messages raised by our RPCs are safe to map; everything else becomes a generic 500.
  const msg = err.message ?? "";
  if (msg.includes("super_admin required")) throw new HttpError(403, "forbidden", "Super administrator only");
  if (err.code === "22023" || err.code === "P0002") throw new HttpError(422, "invalid_proposal", msg.slice(0, 200));
  console.error(`dev console db error in ${what}: ${err.code ?? ""}`);
  throw new HttpError(500, "internal_error", "Internal error");
}

export class SupabaseDevStore implements DevStore {
  private readonly db: SupabaseClient;
  private readonly userId: string;
  constructor(db: SupabaseClient, userId: string) {
    this.db = db;
    this.userId = userId;
  }

  async isSuperAdmin(userId: string) {
    const { data, error } = await this.db.from("profiles").select("platform_role").eq("id", userId).maybeSingle();
    if (error) dbFail("profile", error);
    return (data as { platform_role?: string } | null)?.platform_role === "super_admin";
  }

  async spentTodayMicroUsd() {
    const { data, error } = await this.db.rpc("ai_spend_today", { p_kind: "dev" });
    if (error) dbFail("spend", error);
    return Number(data ?? 0);
  }

  private secret(): string {
    // Signed with AI_USAGE_SIGNING_SECRET; the database verifies it (migration 20261219000001). Fails closed.
    const secret = getUsageSigningSecret();
    if (!secret) throw new HttpError(503, "ai_not_configured", "AI usage signing is not configured (AI_USAGE_SIGNING_SECRET).");
    return secret;
  }

  async reserveUsage(r: { agent_id: string; model: string; max_cost_micro_usd: number; cap_micro_usd: number }) {
    return reserveUsage(this.db, {
      kind: "dev", organization_id: null, user_id: this.userId, agent_id: r.agent_id, model: r.model,
      max_cost_usd_micros: r.max_cost_micro_usd, cap_usd_micros: r.cap_micro_usd, platform_cap_usd_micros: null,
    }, this.secret());
  }

  async settleUsage(reservationId: string, u: { input_tokens: number; output_tokens: number; cost_micro_usd: number }) {
    return settleUsage(this.db, {
      reservation_id: reservationId, user_id: this.userId,
      input_tokens: u.input_tokens, output_tokens: u.output_tokens, cost_usd_micros: u.cost_micro_usd,
    }, this.secret());
  }

  async createConversation(agentId: string, title: string) {
    const { data, error } = await this.db.from("dev_agent_conversations").insert({ agent_id: agentId, title }).select("id").single();
    if (error) dbFail("conversation", error);
    return (data as { id: string }).id;
  }

  async getConversation(id: string) {
    const { data, error } = await this.db.from("dev_agent_conversations").select("id, agent_id").eq("id", id).maybeSingle();
    if (error) dbFail("conversation", error);
    return (data as { id: string; agent_id: string } | null) ?? null;
  }

  async listMessages(conversationId: string, limit: number) {
    const { data, error } = await this.db
      .from("dev_agent_messages").select("role, content, created_at").eq("conversation_id", conversationId)
      .order("created_at", { ascending: false }).limit(limit);
    if (error) dbFail("messages", error);
    return ((data ?? []) as { role: "user" | "assistant"; content: string }[]).reverse().map(({ role, content }) => ({ role, content }));
  }

  async addMessage(conversationId: string, role: "user" | "assistant", content: string, proposalId: string | null = null) {
    const { error } = await this.db.from("dev_agent_messages").insert({ conversation_id: conversationId, role, content, proposal_id: proposalId });
    if (error) dbFail("message", error);
  }

  async createProposal(conversationId: string | null, canonical: string) {
    const { data, error } = await this.db.rpc("create_dev_proposal", { p_conversation_id: conversationId, p_canonical: canonical });
    if (error) dbFail("create_proposal", error);
    return data as { id: string; proposal_sha256: string; expires_at: string };
  }

  async getProposal(id: string) {
    const { data, error } = await this.db.from("dev_change_proposals").select("*").eq("id", id).maybeSingle();
    if (error) dbFail("proposal", error);
    return (data as ProposalRow | null) ?? null;
  }

  async listProposals(limit: number) {
    const { data, error } = await this.db.from("dev_change_proposals").select(LIST_COLUMNS).order("created_at", { ascending: false }).limit(limit);
    if (error) dbFail("proposals", error);
    return (data ?? []) as unknown as Omit<ProposalRow, "files" | "canonical_payload">[];
  }

  async approve(id: string, sha256: string) {
    const { data, error } = await this.db.rpc("approve_proposal", { p_id: id, p_sha256: sha256 });
    if (error) dbFail("approve", error);
    return data as ApproveResult;
  }

  async reject(id: string) {
    const { data, error } = await this.db.rpc("reject_proposal", { p_id: id });
    if (error) dbFail("reject", error);
    return data as RejectResult;
  }

  async recordOutcome(id: string, status: "committed" | "failed" | "stale", o: { commit_sha?: string; commit_url?: string | null; failure?: string; deploy_state?: string }) {
    const { error } = await this.db.rpc("record_proposal_outcome", {
      p_id: id, p_status: status, p_commit_sha: o.commit_sha ?? null, p_commit_url: o.commit_url ?? null,
      p_failure: o.failure ?? null, p_deploy_state: o.deploy_state ?? null,
    });
    if (error) dbFail("outcome", error);
  }

  async setDeployState(id: string, state: string, url: string | null) {
    const { error } = await this.db.rpc("set_proposal_deploy_state", { p_id: id, p_state: state, p_url: url });
    if (error) dbFail("deploy_state", error);
  }
}
