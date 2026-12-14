// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorResponse, HttpError, json } from "./http.ts";

afterEach(() => vi.restoreAllMocks());

describe("errorResponse", () => {
  it("passes HttpError through with its status/code", async () => {
    const res = errorResponse(new HttpError(401, "unauthorized", "Sign in required"), "r1");
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in required" } });
  });

  it("hides internals of unknown errors and logs with the request id", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = errorResponse(new Error("password=hunter2 at /srv/secret/path.ts:12"), "req-123");
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: { code: "internal_error", message: "Internal error" } });
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("/srv");
    expect(spy.mock.calls[0][0]).toContain("req-123");
  });

  it("json() sets no-store", () => {
    expect(json(200, {}).headers.get("cache-control")).toBe("no-store");
  });
});
