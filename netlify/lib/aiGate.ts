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

export interface UsageRecord {
  kind: "hotel" | "dev";
  organization_id: string | null;
  user_id: string;
  agent_id: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd_micros: number;
}

/** Builds the exact payload text the database verifies, and its HMAC-SHA256 hex signature. */
export function signUsage(rec: UsageRecord, secret: string, now = Date.now()): { p_payload: string; p_signature: string } {
  const payload = JSON.stringify({
    v: 1,
    kind: rec.kind,
    organization_id: rec.organization_id,
    user_id: rec.user_id,
    agent_id: rec.agent_id,
    model: rec.model,
    input_tokens: rec.input_tokens,
    output_tokens: rec.output_tokens,
    cost_usd_micros: rec.cost_usd_micros,
    nonce: randomUUID(),
    issued_at_ms: now,
  });
  return { p_payload: payload, p_signature: createHmac("sha256", secret).update(payload, "utf8").digest("hex") };
}
