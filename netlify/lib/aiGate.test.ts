import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { aiDisabledReason, apiBaseUrl, reserveUsage, settleUsage, signReservation, signSettlement } from "./aiGate.ts";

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

  const res = { kind: "hotel" as const, organization_id: "o", user_id: "u", agent_id: "a", model: "m", max_cost_usd_micros: 10.2, cap_usd_micros: 250000, platform_cap_usd_micros: 250000 };

  it("signs the exact reservation payload with HMAC-SHA256 and a fresh nonce each time", () => {
    const a = signReservation(res, "s".repeat(32), 1000);
    const b = signReservation(res, "s".repeat(32), 1000);
    expect(a.p_signature).toBe(createHmac("sha256", "s".repeat(32)).update(a.p_payload).digest("hex"));
    expect(JSON.parse(a.p_payload)).toMatchObject({ v: 1, op: "reserve", ...res, max_cost_usd_micros: 11, issued_at_ms: 1000 });
    expect(JSON.parse(a.p_payload).nonce).not.toBe(JSON.parse(b.p_payload).nonce);
    expect(() => signReservation({ ...res, kind: "dev" }, "s".repeat(32))).toThrow();
  });

  it("signs settlements for one reservation", () => {
    const s = signSettlement({ reservation_id: "r", user_id: "u", input_tokens: 1, output_tokens: 2, cost_usd_micros: 3 }, "s".repeat(32), 5);
    expect(JSON.parse(s.p_payload)).toMatchObject({ v: 1, op: "settle", reservation_id: "r", user_id: "u", cost_usd_micros: 3, issued_at_ms: 5 });
  });

  it("maps database refusals to typed results and fails closed on anything else", async () => {
    const db = (data: unknown, code?: string) => ({ rpc: () => Promise.resolve({ data, error: code ? { code } : null }) });
    const k = "s".repeat(32);
    expect(await reserveUsage(db("id-1"), res, k)).toEqual({ ok: true, id: "id-1" });
    expect(await reserveUsage(db(null, "53400"), res, k)).toEqual({ ok: false, reason: "budget" });
    expect(await reserveUsage(db(null, "P0001"), res, k)).toEqual({ ok: false, reason: "rate_limit" });
    expect(await reserveUsage(db(null, "55000"), res, k)).toEqual({ ok: false, reason: "unavailable" });
    expect(await reserveUsage(db(null), res, k)).toEqual({ ok: false, reason: "unavailable" });
    expect(await settleUsage(db("r"), { reservation_id: "r", user_id: "u", input_tokens: 0, output_tokens: 0, cost_usd_micros: 0 }, k)).toBe(true);
    expect(await settleUsage(db(null, "P0002"), { reservation_id: "r", user_id: "u", input_tokens: 0, output_tokens: 0, cost_usd_micros: 0 }, k)).toBe(false);
  });
});
