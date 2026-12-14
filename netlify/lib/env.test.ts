// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabaseEnv } from "./env.ts";
import { HttpError } from "./http.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getSupabaseEnv", () => {
  it("throws 500 config_error when variables are missing", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    try {
      getSupabaseEnv();
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(500);
      expect((e as HttpError).code).toBe("config_error");
    }
  });

  it("returns url + publishable key when set", () => {
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_placeholder");
    expect(getSupabaseEnv()).toEqual({ url: "http://127.0.0.1:54321", publishableKey: "sb_publishable_placeholder" });
  });
});
