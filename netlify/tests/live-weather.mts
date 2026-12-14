// LIVE test: calls the REAL Open-Meteo API through netlify/lib/openMeteo.ts (not part of `vitest run`).
// Run:  NODE_USE_ENV_PROXY=1 node --experimental-strip-types netlify/tests/live-weather.mts
// (NODE_USE_ENV_PROXY=1 makes Node 22 honour HTTPS_PROXY in sandboxes behind a proxy.)
// Uses the free endpoint (no key) and a fictional demo hotel location. Makes ~3 API calls.
import { createOpenMeteoClient, OpenMeteoError, type ForecastQuery, type ForecastResult } from "../lib/openMeteo.ts";

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
};

// apiKey: null => always the free endpoint, regardless of the environment.
const client = createOpenMeteoClient({ apiKey: null });
const demo: ForecastQuery = { latitude: 25.7907, longitude: -80.13, timezone: "America/New_York", units: "imperial" };

async function withRetry(q: ForecastQuery, tries = 3): Promise<ForecastResult> {
  for (let i = 1; ; i++) {
    try {
      return await client.getForecast(q);
    } catch (err) {
      const retryable = err instanceof OpenMeteoError && (err.kind === "timeout" || err.kind === "network");
      console.log(`attempt ${i} failed: ${err instanceof OpenMeteoError ? `${err.kind}: ${err.message}` : String(err)}`);
      if (!retryable || i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

const t0 = Date.now();
const first = await withRetry(demo);
console.log(`first call ${Date.now() - t0} ms`);
const { forecast: f } = first;
console.log(JSON.stringify({ units: f.units, current: f.current, daily: f.daily, fetchedAt: first.fetchedAt }, null, 2));

check("HTTP result is not from cache", first.cached === false && first.stale === false);
check("5 daily entries", f.daily.length === 5, String(f.daily.length));
check("temperature is a plausible Fahrenheit value for Miami Beach (30..110)", f.current.temperature > 30 && f.current.temperature < 110, `${f.current.temperature} ${f.units.temperature}`);
check("humidity within 0..100", f.current.relative_humidity >= 0 && f.current.relative_humidity <= 100);
check("current label comes from the WMO map", f.current.label !== "Unknown conditions", `${f.current.weather_code} -> ${f.current.label}`);
check("daily high >= low on every day", f.daily.every((d) => d.temperature_max >= d.temperature_min));
check("daily dates are YYYY-MM-DD", f.daily.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)));

const t1 = Date.now();
const second = await client.getForecast(demo);
check("second call served from cache without network", second.cached === true && Date.now() - t1 < 50, `${Date.now() - t1} ms`);

// Real error path: out-of-range latitude is rejected locally; a bad timezone is rejected by the API (HTTP 400).
try {
  await client.getForecast({ ...demo, timezone: "Not/AZone" });
  check("invalid timezone is rejected by the real API", false, "no error thrown");
} catch (err) {
  const e = err as OpenMeteoError;
  check("invalid timezone -> real HTTP 400 mapped to bad_request", e instanceof OpenMeteoError && e.kind === "bad_request" && e.status === 400, e.message.slice(0, 120));
}

console.log(failures === 0 ? "\nLIVE TEST PASSED" : `\nLIVE TEST FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
