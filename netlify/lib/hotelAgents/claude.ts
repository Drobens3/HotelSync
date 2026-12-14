// One Claude Messages API call for the hotel agents. No automatic retry (a retry could exceed the 60 s limit and
// spend-cap 429s never recover). API key stays server-side. Errors map to typed HttpErrors with fixed messages.
import { HttpError } from "../http.ts";
import type { AnthropicConfig } from "./config.ts";
import type { Usage } from "./pricing.ts";

export const ANTHROPIC_VERSION = "2026-10-21"; // docs/research/claude-api.md (example request headers)
export const CLAUDE_TIMEOUT_MS = 50_000;

export type ClaudeBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: string; [k: string]: unknown };

export interface ClaudeResponse {
  id: string;
  model: string;
  content: ClaudeBlock[];
  stop_reason: string | null;
  usage: Usage;
}

export async function callClaude(cfg: AnthropicConfig, body: unknown, requestId: string): Promise<ClaudeResponse> {
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": cfg.apiKey, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CLAUDE_TIMEOUT_MS),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    console.error(`[${requestId}] claude request failed: ${name}`);
    if (name === "TimeoutError" || name === "AbortError") throw new HttpError(504, "ai_timeout", "The AI provider did not answer in time. Try a shorter request.");
    throw new HttpError(502, "ai_unreachable", "The AI provider could not be reached.");
  }
  if (!res.ok) {
    let type = "";
    try {
      type = ((await res.json()) as { error?: { type?: string } }).error?.type ?? "";
    } catch {
      /* ignore body */
    }
    console.error(`[${requestId}] claude error: HTTP ${res.status} ${type}`);
    if (res.status === 401 || res.status === 403) throw new HttpError(502, "ai_auth_failed", "The AI provider rejected the server's credentials.");
    if (res.status === 429) throw new HttpError(429, "ai_rate_limited", "The AI provider is rate limiting or its spend limit was reached. Try again later.");
    if (res.status === 529 || res.status >= 500) throw new HttpError(503, "ai_unavailable", "The AI provider is overloaded or unavailable. Try again shortly.");
    throw new HttpError(502, "ai_request_rejected", "The AI provider rejected the request.");
  }
  let data: ClaudeResponse;
  try {
    data = (await res.json()) as ClaudeResponse;
  } catch {
    throw new HttpError(502, "ai_bad_response", "Unexpected response from the AI provider.");
  }
  if (!data || !Array.isArray(data.content) || !data.usage || typeof data.usage.input_tokens !== "number" || typeof data.usage.output_tokens !== "number") {
    throw new HttpError(502, "ai_bad_response", "Unexpected response from the AI provider.");
  }
  return data;
}
