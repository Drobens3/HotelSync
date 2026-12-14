// @vitest-environment node
import { describe, expect, it } from "vitest";
import health, { config } from "../../functions/health.mts";

const ctx = { requestId: "test-req" } as never;

describe("GET /api/health", () => {
  it("returns ok + service + ISO time, no-store, no config", async () => {
    const res = await health(new Request("http://x/api/health"), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe("hotelsync");
    expect(new Date(body.time).toISOString()).toBe(body.time);
    expect(Object.keys(body).sort()).toEqual(["ok", "service", "time"]);
  });

  it("rejects non-GET with JSON 405", async () => {
    const res = await health(new Request("http://x/api/health", { method: "POST" }), ctx);
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET");
    expect((await res.json()).error.code).toBe("method_not_allowed");
  });

  it("declares path /api/health", () => {
    expect(config.path).toBe("/api/health");
  });
});
