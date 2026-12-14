// @vitest-environment node
// MOCKED unit tests: @supabase/supabase-js is replaced, so getClaims() and the table queries
// are fakes. They prove our control flow only; real token verification is exercised by
// netlify/tests/live-me.mts against the local Supabase stack.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
const tables: Record<string, { data: unknown; error: unknown }> = {};
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getClaims },
    from: (t: string) => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.maybeSingle = () => Promise.resolve(tables[t]);
      q.then = (res: (v: unknown) => unknown) => Promise.resolve(tables[t]).then(res);
      return q;
    },
  }),
}));

import me from "../../functions/me.mts";

const ctx = { requestId: "test-req" } as never;
const call = (headers: Record<string, string> = {}, method = "GET") =>
  me(new Request("http://x/api/me", { method, headers }), ctx);

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_placeholder");
  getClaims.mockReset();
  tables.profiles = { data: { id: "u1", display_name: "Ada", platform_role: "user" }, error: null };
  tables.organization_members = {
    data: [{ organization_id: "o1", role: "owner", organizations: { id: "o1", name: "Demo Hotels" } }],
    error: null,
  };
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/me", () => {
  it("405 for non-GET", async () => {
    expect((await call({}, "POST")).status).toBe(405);
  });

  it("401 without Authorization header", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
    expect(getClaims).not.toHaveBeenCalled();
  });

  it.each(["Basic abc", "Bearer", "Bearer ", "Bearer a b", "bearer", "Token abc"])("401 for malformed header %j", async (h) => {
    const res = await call({ authorization: h });
    expect(res.status).toBe(401);
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("401 when getClaims rejects the token (getClaims MOCKED)", async () => {
    getClaims.mockResolvedValue({ data: null, error: { message: "invalid JWT" } });
    const res = await call({ authorization: "Bearer aaa.bbb.ccc" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in required" } });
  });

  it("401 when getClaims throws on a tampered token (MOCKED)", async () => {
    getClaims.mockRejectedValue(new SyntaxError("Unexpected token in JSON"));
    const res = await call({ authorization: "Bearer aaa.bbb.ccc" });
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  it("401 for an anon-role token even if signature is valid (MOCKED)", async () => {
    getClaims.mockResolvedValue({ data: { claims: { role: "anon" } }, error: null });
    expect((await call({ authorization: "Bearer aaa.bbb.ccc" })).status).toBe(401);
  });

  it("500 config_error when env missing, without leaking names", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call({ authorization: "Bearer aaa.bbb.ccc" });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text).error.code).toBe("config_error");
    expect(text).not.toContain("SUPABASE");
  });

  it("200 with profile and memberships for a valid token (MOCKED)", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "u1", role: "authenticated", email: "a@example.com" } }, error: null });
    const res = await call({ authorization: "Bearer aaa.bbb.ccc" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      user: { id: "u1", email: "a@example.com" },
      platform_role: "user",
      memberships: [{ organization_id: "o1", organization_name: "Demo Hotels", role: "owner" }],
    });
  });

  it("500 generic when a query fails; error details not leaked", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "u1", role: "authenticated" } }, error: null });
    tables.profiles = { data: null, error: { code: "42501", message: "permission denied for table profiles" } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call({ authorization: "Bearer aaa.bbb.ccc" });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("permission denied");
    expect(JSON.parse(text).error.code).toBe("internal_error");
  });
});
