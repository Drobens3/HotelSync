// @vitest-environment node
// MOCKED unit tests: @supabase/supabase-js (getClaims + properties query) and global fetch
// (Open-Meteo) are fakes. Real behaviour: netlify/tests/live-weather.mts and live-weather-e2e.mts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
let property: { data: unknown; error: unknown };
const eqSpy = vi.fn();
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getClaims },
    from: () => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = (...a: unknown[]) => (eqSpy(...a), q);
      q.maybeSingle = () => Promise.resolve(property);
      return q;
    },
  }),
}));

import weather from "../../functions/weather.mts";
import { defaultClient } from "../../lib/openMeteo.ts";
import { rawFixture } from "../../lib/openMeteo.fixture.ts";

const PID = "7b0e5b3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const ctx = { requestId: "test-req" } as never;
const call = (qs = `?property_id=${PID}`, headers: Record<string, string> = { authorization: "Bearer abc.def.ghi" }, method = "GET") =>
  weather(new Request(`http://x/api/weather${qs}`, { method, headers }), ctx);

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_placeholder");
  vi.stubEnv("OPEN_METEO_API_KEY", "");
  getClaims.mockReset().mockResolvedValue({ data: { claims: { sub: "u1", role: "authenticated" } }, error: null });
  property = { data: { id: PID, latitude: 25.7907, longitude: -80.13, timezone: "America/New_York", currency: "USD" }, error: null };
  fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify(rawFixture())));
  vi.stubGlobal("fetch", fetchMock);
  defaultClient.clearCache();
  eqSpy.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/weather", () => {
  it("405 for non-GET", async () => {
    expect((await call(undefined, undefined, "POST")).status).toBe(405);
  });
  it("401 without a token; nothing is fetched", async () => {
    const res = await call(undefined, {});
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("401 when the token does not verify", async () => {
    getClaims.mockResolvedValue({ data: null, error: new Error("bad") });
    expect((await call()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(["", "?property_id=", "?property_id=not-a-uuid", "?property_id=1 or 1=1", `?property_id=${PID}x`])("400 for %j", async (qs) => {
    const res = await call(qs);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_request");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("404 not_found when RLS hides the property (non-member); no Open-Meteo call", async () => {
    property = { data: null, error: null };
    const res = await call();
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("500 when the property query errors (no details leaked)", async () => {
    property = { data: null, error: { code: "XX000", message: "secret detail" } };
    const res = await call();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret detail");
  });
  it("422 no_coordinates when lat/lon are null", async () => {
    property = { data: { id: PID, latitude: null, longitude: null, timezone: "UTC", currency: "EUR" }, error: null };
    const res = await call();
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("no_coordinates");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("200 with the documented shape, imperial units for USD, private cache header", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
    const b = await res.json();
    expect(b).toMatchObject({
      property_id: PID,
      location: { latitude: 25.7907, longitude: -80.13, timezone: "America/New_York" },
      units: { system: "imperial", temperature: "°F" },
      attribution: { text: "Weather data by Open-Meteo.com", url: "https://open-meteo.com/", license: "CC BY 4.0" },
      cached: false,
    });
    expect(b.current.label).toBe("Overcast");
    expect(b.daily).toHaveLength(5);
    expect(typeof b.fetched_at).toBe("string");
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.searchParams.get("temperature_unit")).toBe("fahrenheit");
    expect(url.searchParams.get("latitude")).toBe("25.7907");
  });
  it("metric for non-USD, and second call is served from cache", async () => {
    property = { data: { id: PID, latitude: "48.8566", longitude: "2.3522", timezone: "Europe/Paris", currency: "EUR" }, error: null };
    const a = await (await call()).json();
    const b = await (await call()).json();
    expect(a.units.system).toBe("metric");
    expect(a.cached).toBe(false);
    expect(b.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("502 upstream_error without internals when Open-Meteo fails", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: true, reason: "Cannot initialize SurfacePressureAndHeightVariable" }), { status: 400 }));
    const res = await call();
    expect(res.status).toBe(502);
    const text = JSON.stringify(await res.json());
    expect(text).toContain("upstream_error");
    expect(text).not.toContain("Surface");
  });
  it("502 on timeout / network error", async () => {
    fetchMock.mockRejectedValue(new DOMException("t", "TimeoutError"));
    expect((await call()).status).toBe(502);
  });
  it("502 when Open-Meteo returns a malformed body (never fabricates)", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ current: {} })));
    expect((await call()).status).toBe(502);
  });
});
