import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { aiDisabledReason, apiBaseUrl, signUsage } from "./aiGate.ts";

afterEach(() => vi.unstubAllEnvs());

describe("aiGate", () => {
  it("is off unless AI_LIVE_ENABLED is exactly 'true', then needs a key and a long signing secret", () => {
    vi.stubEnv("AI_LIVE_ENABLED", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    vi.stubEnv("AI_USAGE_SIGNING_SECRET", "x".repeat(40));
    expect(aiDisabledReason()).toBe("live_ai_disabled");
    vi.stubEnv("AI_LIVE_ENABLED", "TRUE");
    expect(aiDisabledReason()).toBe("live_ai_disabled");
    vi.stubEnv("AI_LIVE_ENABLED", "true");
    expect(aiDisabledReason()).toBeNull();
    vi.stubEnv("AI_USAGE_SIGNING_SECRET", "short");
    expect(aiDisabledReason()).toBe("missing_signing_secret");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(aiDisabledReason()).toBe("missing_api_key");
  });

  it("API URL overrides are honoured only for loopback mock servers (Vera L3)", () => {
    vi.stubEnv("ANTHROPIC_API_URL", "http://127.0.0.1:9999");
    expect(apiBaseUrl("ANTHROPIC_API_URL", "https://api.anthropic.com")).toBe("http://127.0.0.1:9999");
    for (const bad of ["https://evil.example", "http://127.0.0.1.evil.example", "http://localhost.evil.example:80", "http://10.0.0.1"]) {
      vi.stubEnv("ANTHROPIC_API_URL", bad);
      expect(apiBaseUrl("ANTHROPIC_API_URL", "https://api.anthropic.com")).toBe("https://api.anthropic.com");
    }
  });

  it("signs the exact payload with HMAC-SHA256 and a fresh nonce each time", () => {
    const rec = { kind: "hotel" as const, organization_id: "o", user_id: "u", agent_id: "a", model: "m", input_tokens: 1, output_tokens: 2, cost_usd_micros: 3 };
    const a = signUsage(rec, "s".repeat(32), 1000);
    const b = signUsage(rec, "s".repeat(32), 1000);
    expect(a.p_signature).toBe(createHmac("sha256", "s".repeat(32)).update(a.p_payload).digest("hex"));
    expect(JSON.parse(a.p_payload)).toMatchObject({ v: 1, ...rec, issued_at_ms: 1000 });
    expect(JSON.parse(a.p_payload).nonce).not.toBe(JSON.parse(b.p_payload).nonce);
  });
});
