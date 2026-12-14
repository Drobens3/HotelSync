import assert from "node:assert/strict";
import { createWeatherClient } from "./weather.mjs";
const fixture = { timezone: "America/New_York", current_units: { temperature_2m: "°F" },
  current: { time: "2026-12-13T21:30", temperature_2m: 76.8, apparent_temperature: 79.1, precipitation: 0, weather_code: 2, wind_speed_10m: 9.4, is_day: 0 },
  daily: { time: ["2026-12-13", "2026-12-14", "2026-12-15"], weather_code: [3, 61, 1], temperature_2m_max: [80, 79, 77], temperature_2m_min: [70, 69, 66],
    precipitation_probability_max: [10, 55, 5], wind_speed_10m_max: [12, 15, 10] } };
let calls = 0, clock = 0;
const okFetch = async () => { calls++; return { ok: true, status: 200, json: async () => fixture }; };
const MOCK = "[MOCKED]";
const c1 = createWeatherClient({ fetchImpl: okFetch, now: () => clock });
const args = { lat: 25.7907, lon: -80.13, timezone: "America/New_York" };
let r = await c1(args); assert.equal(r.cache, "miss"); assert.equal(r.daily[1].condition, "Slight rain"); console.log(MOCK, "PASS miss → parsed", r.current, r.daily[1]);
r = await c1(args); assert.equal(r.cache, "hit"); assert.equal(calls, 1); console.log(MOCK, "PASS second call served from cache, fetch calls =", calls);
clock += 16 * 60_000; r = await c1(args); assert.equal(calls, 2); console.log(MOCK, "PASS TTL expiry refetches");
const failing = createWeatherClient({ fetchImpl: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); } });
r = await failing(args); assert.deepEqual(r, { unavailable: true, reason: "timeout" }); console.log(MOCK, "PASS timeout → unavailable (no invented data)", r);
const bad = createWeatherClient({ fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: true, reason: "Latitude must be in range of -90 to 90°. Given: 999.0." }) }) });
r = await bad({ ...args, lat: 89.9 }); assert.equal(r.unavailable, true); console.log(MOCK, "PASS API error surfaced:", r.reason);
await assert.rejects(c1({ ...args, lat: 999 }), /invalid_coordinates/); console.log(MOCK, "PASS invalid coordinates rejected before any request");
if (process.env.LIVE === "1") {
  const live = createWeatherClient();
  r = await live(args); assert.ok(!r.unavailable, "live request failed: " + r.reason); assert.equal(r.daily.length, 3); console.log("[LIVE] PASS real Open-Meteo response:", JSON.stringify({ asOf: r.asOf, current: r.current, daily: r.daily }));
}
