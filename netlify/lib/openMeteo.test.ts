// @vitest-environment node
// MOCKED unit tests: fetch is replaced by fakes whose body follows the response shape recorded in
// docs/research/open-meteo.md. They prove mapping/validation/cache/error logic only; real API
// behaviour is exercised by netlify/tests/live-weather.mts (LIVE).
import { describe, expect, it, vi } from "vitest";
import {
  buildUrl, cacheKey, createOpenMeteoClient, describeWeatherCode, MAX_STALE_MS, OpenMeteoError, parseForecast, unitsForCurrency,
} from "./openMeteo.ts";
import { rawFixture } from "./openMeteo.fixture.ts";

const q = { latitude: 25.7907, longitude: -80.13, timezone: "America/New_York", units: "imperial" as const };
const okFetch = (body: unknown = rawFixture(), status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("WMO mapping", () => {
  it("maps known codes to label + icon, day/night aware", () => {
    expect(describeWeatherCode(0)).toEqual({ label: "Clear sky", icon: "clear-day" });
    expect(describeWeatherCode(0, false).icon).toBe("clear-night");
    expect(describeWeatherCode(2, false).icon).toBe("partly-cloudy-night");
    expect(describeWeatherCode(95).icon).toBe("thunderstorm");
    expect(describeWeatherCode(65)).toEqual({ label: "Heavy rain", icon: "rain" });
  });
  it("never invents a description for an unknown code", () => {
    expect(describeWeatherCode(1234)).toEqual({ label: "Unknown conditions", icon: "unknown" });
  });
});

describe("units and URL", () => {
  it("USD => imperial, otherwise metric", () => {
    expect(unitsForCurrency("USD")).toBe("imperial");
    expect(unitsForCurrency("eur")).toBe("metric");
    expect(unitsForCurrency(null)).toBe("metric");
  });
  it("builds the free URL with the expected parameters", () => {
    const u = new URL(buildUrl(q));
    expect(u.origin + u.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(u.searchParams.get("forecast_days")).toBe("5");
    expect(u.searchParams.get("timezone")).toBe("America/New_York");
    expect(u.searchParams.get("temperature_unit")).toBe("fahrenheit");
    expect(u.searchParams.get("wind_speed_unit")).toBe("mph");
    expect(u.searchParams.has("apikey")).toBe(false);
  });
  it("metric sends no unit overrides", () => {
    const u = new URL(buildUrl({ ...q, units: "metric" }));
    expect(u.searchParams.has("temperature_unit")).toBe(false);
  });
  it("uses the customer host when a key is configured", () => {
    const u = new URL(buildUrl(q, "dummy-key"));
    expect(u.host).toBe("customer-api.open-meteo.com");
    expect(u.searchParams.get("apikey")).toBe("dummy-key");
  });
  it("cache key rounds coordinates to 2 decimals", () => {
    expect(cacheKey(q)).toBe(cacheKey({ ...q, latitude: 25.7949 }));
    expect(cacheKey(q)).not.toBe(cacheKey({ ...q, units: "metric" }));
  });
});

describe("parseForecast", () => {
  it("maps the response", () => {
    const f = parseForecast(rawFixture(), "imperial");
    expect(f.units).toEqual({ system: "imperial", temperature: "°F", wind_speed: "mph", precipitation: "in" });
    expect(f.current).toMatchObject({ temperature: 76.6, label: "Overcast", icon: "cloudy", is_day: false, wind_speed: 19.2 });
    expect(f.daily).toHaveLength(5);
    expect(f.daily[2]).toMatchObject({ date: "2026-12-15", label: "Slight rain showers", icon: "rain-showers", precipitation_probability_max: 92 });
    expect(f.daily[3].precipitation_probability_max).toBeNull();
  });
  it.each([
    ["null", null],
    ["no current", { daily: rawFixture().daily }],
    ["no daily", { current: rawFixture().current }],
    ["string temperature", { ...rawFixture(), current: { ...rawFixture().current, temperature_2m: "76" } }],
    ["bad is_day", { ...rawFixture(), current: { ...rawFixture().current, is_day: 2 } }],
    ["length mismatch", { ...rawFixture(), daily: { ...rawFixture().daily, weather_code: [1] } }],
    ["NaN-like value", { ...rawFixture(), daily: { ...rawFixture().daily, temperature_2m_max: [1, 2, 3, 4, "x"] } }],
  ])("rejects malformed shape: %s", (_n, raw) => {
    expect(() => parseForecast(raw, "metric")).toThrowError(OpenMeteoError);
  });
});

describe("client (fetch MOCKED)", () => {
  it("fetches, then serves from cache within the TTL, then refetches after it", async () => {
    let t = 1_000_000;
    const f = okFetch();
    const c = createOpenMeteoClient({ fetchImpl: f as never, now: () => t, apiKey: null });
    const a = await c.getForecast(q);
    expect(a).toMatchObject({ cached: false, stale: false });
    t += 14 * 60_000;
    const b = await c.getForecast({ ...q, latitude: 25.7949 }); // same rounded key
    expect(b).toMatchObject({ cached: true, stale: false, fetchedAt: a.fetchedAt });
    expect(f).toHaveBeenCalledTimes(1);
    t += 2 * 60_000;
    expect((await c.getForecast(q)).cached).toBe(false);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("separate cache entries per units", async () => {
    const f = okFetch();
    const c = createOpenMeteoClient({ fetchImpl: f as never, apiKey: null });
    await c.getForecast(q);
    await c.getForecast({ ...q, units: "metric" });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("passes an AbortSignal (timeout)", async () => {
    const f = okFetch();
    await createOpenMeteoClient({ fetchImpl: f as never, apiKey: null }).getForecast(q);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("maps a timeout to kind=timeout", async () => {
    const f = vi.fn(async () => { throw new DOMException("t", "TimeoutError"); });
    await expect(createOpenMeteoClient({ fetchImpl: f as never, apiKey: null }).getForecast(q)).rejects.toMatchObject({ kind: "timeout" });
  });
  it("maps a network failure to kind=network", async () => {
    const f = vi.fn(async () => { throw new TypeError("fetch failed"); });
    await expect(createOpenMeteoClient({ fetchImpl: f as never, apiKey: null }).getForecast(q)).rejects.toMatchObject({ kind: "network" });
  });
  it("reads {error:true, reason} on HTTP 400", async () => {
    const f = okFetch({ error: true, reason: "Latitude must be in range of -90 to 90°. Given: 999.0." }, 400);
    await expect(createOpenMeteoClient({ fetchImpl: f as never, apiKey: null }).getForecast(q)).rejects.toMatchObject({
      kind: "bad_request", status: 400, message: expect.stringContaining("Latitude must be"),
    });
  });
  it("429 => rate_limited; 500 => upstream_status; non-JSON => upstream_status", async () => {
    const mk = (f: unknown) => createOpenMeteoClient({ fetchImpl: f as never, apiKey: null }).getForecast(q);
    await expect(mk(okFetch({ error: true, reason: "limit" }, 429))).rejects.toMatchObject({ kind: "rate_limited" });
    await expect(mk(okFetch({}, 500))).rejects.toMatchObject({ kind: "upstream_status", status: 500 });
    await expect(mk(vi.fn(async () => new Response("<html>", { status: 502 })))).rejects.toMatchObject({ kind: "upstream_status" });
  });
  it("200 with {error:true} is still an error", async () => {
    await expect(createOpenMeteoClient({ fetchImpl: okFetch({ error: true, reason: "x" }) as never, apiKey: null }).getForecast(q)).rejects.toBeInstanceOf(OpenMeteoError);
  });
  it("200 with a bad shape => invalid_response and nothing is cached", async () => {
    const f = okFetch({ current: {} });
    const c = createOpenMeteoClient({ fetchImpl: f as never, apiKey: null });
    await expect(c.getForecast(q)).rejects.toMatchObject({ kind: "invalid_response" });
    expect(c.cacheSize()).toBe(0);
  });
  it("rejects out-of-range coordinates without calling the API", async () => {
    const f = okFetch();
    await expect(createOpenMeteoClient({ fetchImpl: f as never, apiKey: null }).getForecast({ ...q, latitude: 999 })).rejects.toMatchObject({ kind: "bad_request" });
    expect(f).not.toHaveBeenCalled();
  });
  it("serves flagged stale data when the API fails after the TTL, but not beyond MAX_STALE", async () => {
    let t = 0;
    const f = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(rawFixture()))).mockRejectedValue(new TypeError("down"));
    const c = createOpenMeteoClient({ fetchImpl: f as never, now: () => t, apiKey: null });
    const first = await c.getForecast(q);
    t += 20 * 60_000;
    expect(await c.getForecast(q)).toMatchObject({ cached: true, stale: true, fetchedAt: first.fetchedAt });
    t += MAX_STALE_MS;
    await expect(c.getForecast(q)).rejects.toMatchObject({ kind: "network" });
  });
  it("uses the commercial host only when an apiKey is provided", async () => {
    const f = okFetch();
    await createOpenMeteoClient({ fetchImpl: f as never, apiKey: "dummy" }).getForecast(q);
    expect((f.mock.calls[0] as unknown as [string])[0]).toContain("https://customer-api.open-meteo.com/");
  });
});
