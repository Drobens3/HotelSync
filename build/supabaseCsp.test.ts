import { describe, expect, it } from "vitest";
import { supabaseCspContent, supabaseOrigin } from "./supabaseCsp";

describe("supabaseOrigin", () => {
  it("accepts a hosted project and keeps only the origin", () => {
    expect(supabaseOrigin("https://abcdefghijklmnop.supabase.co/rest/v1/?x=1")).toBe("https://abcdefghijklmnop.supabase.co");
  });
  it("accepts loopback http for local e2e", () => {
    expect(supabaseOrigin("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(supabaseOrigin("http://localhost:54321")).toBe("http://localhost:54321");
  });
  it.each([
    "not a url",
    "http://abcdefghijklmnop.supabase.co",
    "https://supabase.co",
    "https://evil.example.com",
    "https://abcdefghijklmnop.supabase.co.evil.com",
    "https://*.supabase.co",
    "https://a.b.supabase.co",
    "http://192.168.1.5:54321",
  ])("rejects %s", (v) => {
    expect(() => supabaseOrigin(v)).toThrow();
  });
  it("builds a connect-src without wildcards", () => {
    expect(supabaseCspContent("https://abcdefghijklmnop.supabase.co")).toBe("connect-src 'self' https://abcdefghijklmnop.supabase.co");
  });
});
