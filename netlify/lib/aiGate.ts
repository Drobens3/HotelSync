// Shared gate for every Claude API call made by HotelSync (owner decisions, 2026-12-14):
//   * Live AI spending is OFF unless AI_LIVE_ENABLED is exactly "true". Having ANTHROPIC_API_KEY set is not enough.
//   * Usage rows are signed with AI_USAGE_SIGNING_SECRET (HMAC-SHA256); the database checks the signature against its
//     Supabase Vault copy (migration 20261219000001), so browsers cannot forge or replay usage.
//   * *_API_URL overrides (test mocks) are honoured ONLY for loopback hosts, so they cannot redirect production traffic
//     and keys to another server (Vera L3).
// There are no scheduled or background functions: Claude is only called when a signed-in user sends a chat message.
import { createHmac, randomUUID } from "node:crypto";

export function readEnv(name: string): string | undefined {
  const fromNetlify = (globalThis as { Netlify?: { env?: { get(k: string): string | undefined } } }).Netlify?.env?.get(name);
  const value = fromNetlify ?? process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export type AiDisabledReason = "live_ai_disabled" | "missing_api_key" | "missing_signing_secret";

export const MIN_SIGNING_SECRET_LENGTH = 32;

export function isLiveAiEnabled(): boolean {
  return readEnv("AI_LIVE_ENABLED") === "true";
}

export function getUsageSigningSecret(): string | undefined {
  const s = readEnv("AI_USAGE_SIGNING_SECRET");
  return s && s.length >= MIN_SIGNING_SECRET_LENGTH ? s : undefined;
}

/** Why AI calls are off, or null when everything needed for a call is configured. Order: the switch first. */
export function aiDisabledReason(): AiDisabledReason | null {
  if (!isLiveAiEnabled()) return "live_ai_disabled";
  if (!readEnv("ANTHROPIC_API_KEY")) return "missing_api_key";
  if (!getUsageSigningSecret()) return "missing_signing_secret";
  return null;
}

export const AI_DISABLED_MESSAGES: Record<AiDisabledReason, string> = {
  live_ai_disabled: "Live AI is switched off (AI_LIVE_ENABLED is not \"true\"). No request was sent and nothing was charged.",
  missing_api_key: "AI provider not configured: ANTHROPIC_API_KEY is not set for Netlify Functions. No reply was generated.",
  missing_signing_secret: "AI usage signing is not configured (AI_USAGE_SIGNING_SECRET). No reply was generated.",
};

const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/;

/** Returns the override only when it points at a local mock server; otherwise the production default. */
export function apiBaseUrl(overrideVar: string, productionDefault: string): string {
  const o = readEnv(overrideVar);
  if (o === undefined) return productionDefault;
  if (LOOPBACK.test(o)) return o;
  console.error(`config_error: ${overrideVar} ignored (only loopback test servers are allowed)`);
  return productionDefault;
}

/** Signed BEFORE a Claude call: the database checks the caps and the rate limit and reserves the worst case. */
export interface UsageReservation {
  kind: "hotel" | "dev";
  organization_id: string | null;
  user_id: string;
  agent_id: string;
  model: string;
  max_cost_usd_micros: number;
  /** hotel: this organization's daily cap; dev: the platform dev cap. */
  cap_usd_micros: number;
  /** hotel only: the daily cap across all organizations. */
  platform_cap_usd_micros: number | null;
}

/** Signed AFTER the call: the real usage for one open reservation. */
export interface UsageSettlement {
  reservation_id: string;
  user_id: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd_micros: number;
}

function signed(body: Record<string, unknown>, secret: string, now: number): { p_payload: string; p_signature: string } {
  const payload = JSON.stringify({ v: 1, ...body, nonce: randomUUID(), issued_at_ms: now });
  return { p_payload: payload, p_signature: createHmac("sha256", secret).update(payload, "utf8").digest("hex") };
}

/** Builds the exact payload text the database verifies (migration 20261219000001), and its HMAC-SHA256 hex signature. */
export function signReservation(r: UsageReservation, secret: string, now = Date.now()) {
  if (r.kind === "dev" && (r.organization_id !== null || r.platform_cap_usd_micros !== null)) throw new Error("dev reservations carry no organization or platform cap");
  return signed({
    op: "reserve", kind: r.kind, organization_id: r.organization_id, user_id: r.user_id, agent_id: r.agent_id, model: r.model,
    max_cost_usd_micros: Math.ceil(r.max_cost_usd_micros), cap_usd_micros: Math.floor(r.cap_usd_micros),
    platform_cap_usd_micros: r.platform_cap_usd_micros === null ? null : Math.floor(r.platform_cap_usd_micros),
  }, secret, now);
}

export function signSettlement(s: UsageSettlement, secret: string, now = Date.now()) {
  return signed({
    op: "settle", reservation_id: s.reservation_id, user_id: s.user_id,
    input_tokens: s.input_tokens, output_tokens: s.output_tokens, cost_usd_micros: Math.ceil(s.cost_usd_micros),
  }, secret, now);
}

interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

export type ReserveResult = { ok: true; id: string } | { ok: false; reason: "budget" | "rate_limit" | "unavailable" };

/** Reserves the worst case before a Claude call. Anything but a reservation id means: do not call Claude. */
export async function reserveUsage(db: RpcClient, r: UsageReservation, secret: string): Promise<ReserveResult> {
  const { data, error } = await db.rpc("reserve_ai_usage", signReservation(r, secret));
  if (!error && typeof data === "string") return { ok: true, id: data };
  if (error?.code === "53400") return { ok: false, reason: "budget" };
  if (error?.code === "P0001") return { ok: false, reason: "rate_limit" };
  console.error(`reserve_ai_usage failed: ${error?.code ?? "no id"}`);
  return { ok: false, reason: "unavailable" };
}

/** Settles a reservation with the real usage. On failure the reservation keeps its worst case (over-counts). */
export async function settleUsage(db: RpcClient, s: UsageSettlement, secret: string): Promise<boolean> {
  const { error } = await db.rpc("settle_ai_usage", signSettlement(s, secret));
  if (error) console.error(`settle_ai_usage failed: ${error.code ?? ""}`);
  return !error;
}
