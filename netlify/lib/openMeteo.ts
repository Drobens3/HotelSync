// Typed Open-Meteo Forecast client (server-side only).
// Sources: https://open-meteo.com/en/docs  (parameters, WMO codes, 400 {error,reason})
//          https://open-meteo.com/en/terms (free tier: non-commercial; limits are per IP)
// Weather values are NEVER invented: on failure this throws OpenMeteoError (or serves a
// previously fetched, clearly flagged stale entry).
import { getOpenMeteoApiKey } from "./env.ts";

export type UnitSystem = "metric" | "imperial";

export const FREE_BASE_URL = "https://api.open-meteo.com/v1/forecast";
export const COMMERCIAL_BASE_URL = "https://customer-api.open-meteo.com/v1/forecast";
export const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_TTL_MS = 15 * 60_000;
/** Stale entries older than this are not served even when the API is down. */
export const MAX_STALE_MS = 6 * 60 * 60_000;
const MAX_CACHE_ENTRIES = 500;

export const ATTRIBUTION = {
  text: "Weather data by Open-Meteo.com",
  url: "https://open-meteo.com/",
  license: "CC BY 4.0",
} as const;

// ---------------------------------------------------------------- WMO weather codes
export type WeatherIcon =
  | "clear-day" | "clear-night" | "partly-cloudy-day" | "partly-cloudy-night" | "cloudy" | "fog"
  | "drizzle" | "rain" | "freezing-rain" | "snow" | "rain-showers" | "snow-showers" | "thunderstorm" | "unknown";

// Labels from https://open-meteo.com/en/docs ("WMO Weather interpretation codes").
const WMO: Record<number, { label: string; icon: WeatherIcon }> = {
  0: { label: "Clear sky", icon: "clear-day" },
  1: { label: "Mainly clear", icon: "clear-day" },
  2: { label: "Partly cloudy", icon: "partly-cloudy-day" },
  3: { label: "Overcast", icon: "cloudy" },
  45: { label: "Fog", icon: "fog" },
  48: { label: "Depositing rime fog", icon: "fog" },
  51: { label: "Light drizzle", icon: "drizzle" },
  53: { label: "Moderate drizzle", icon: "drizzle" },
  55: { label: "Dense drizzle", icon: "drizzle" },
  56: { label: "Light freezing drizzle", icon: "freezing-rain" },
  57: { label: "Dense freezing drizzle", icon: "freezing-rain" },
  61: { label: "Slight rain", icon: "rain" },
  63: { label: "Moderate rain", icon: "rain" },
  65: { label: "Heavy rain", icon: "rain" },
  66: { label: "Light freezing rain", icon: "freezing-rain" },
  67: { label: "Heavy freezing rain", icon: "freezing-rain" },
  71: { label: "Slight snowfall", icon: "snow" },
  73: { label: "Moderate snowfall", icon: "snow" },
  75: { label: "Heavy snowfall", icon: "snow" },
  77: { label: "Snow grains", icon: "snow" },
  80: { label: "Slight rain showers", icon: "rain-showers" },
  81: { label: "Moderate rain showers", icon: "rain-showers" },
  82: { label: "Violent rain showers", icon: "rain-showers" },
  85: { label: "Slight snow showers", icon: "snow-showers" },
  86: { label: "Heavy snow showers", icon: "snow-showers" },
  95: { label: "Thunderstorm", icon: "thunderstorm" },
  96: { label: "Thunderstorm with slight hail", icon: "thunderstorm" },
  97: { label: "Heavy thunderstorm", icon: "thunderstorm" },
  99: { label: "Thunderstorm with heavy hail", icon: "thunderstorm" },
};

export function describeWeatherCode(code: number, isDay = true): { label: string; icon: WeatherIcon } {
  const entry = WMO[code];
  if (!entry) return { label: "Unknown conditions", icon: "unknown" };
  if (!isDay) {
    if (entry.icon === "clear-day") return { label: entry.label, icon: "clear-night" };
    if (entry.icon === "partly-cloudy-day") return { label: entry.label, icon: "partly-cloudy-night" };
  }
  return entry;
}

// ---------------------------------------------------------------- types
export interface ForecastQuery {
  latitude: number;
  longitude: number;
  timezone: string;
  units: UnitSystem;
}

export interface CurrentConditions {
  time: string; // local time at the property, no offset (as returned by the API)
  temperature: number;
  apparent_temperature: number;
  relative_humidity: number;
  precipitation: number;
  weather_code: number;
  label: string;
  icon: WeatherIcon;
  wind_speed: number;
  is_day: boolean;
}

export interface DailyForecast {
  date: string; // YYYY-MM-DD, the property's local date
  weather_code: number;
  label: string;
  icon: WeatherIcon;
  temperature_max: number;
  temperature_min: number;
  precipitation_probability_max: number | null;
  sunrise: string;
  sunset: string;
}

export interface UnitLabels {
  system: UnitSystem;
  temperature: "°C" | "°F";
  wind_speed: "km/h" | "mph";
  precipitation: "mm" | "in";
}

export interface Forecast {
  units: UnitLabels;
  current: CurrentConditions;
  daily: DailyForecast[];
}

export interface ForecastResult {
  forecast: Forecast;
  fetchedAt: string; // ISO UTC time the data was fetched from Open-Meteo
  cached: boolean;
  /** true only when the API failed and an older cached entry was served instead. */
  stale: boolean;
}

export type OpenMeteoErrorKind = "timeout" | "network" | "bad_request" | "rate_limited" | "upstream_status" | "invalid_response";

export class OpenMeteoError extends Error {
  readonly kind: OpenMeteoErrorKind;
  readonly status?: number;
  constructor(kind: OpenMeteoErrorKind, message: string, status?: number) {
    super(message);
    this.name = "OpenMeteoError";
    this.kind = kind;
    this.status = status;
  }
}

// ---------------------------------------------------------------- helpers
export function unitsForCurrency(currency: string | null | undefined): UnitSystem {
  return currency?.toUpperCase() === "USD" ? "imperial" : "metric";
}

export function unitLabels(system: UnitSystem): UnitLabels {
  return system === "imperial"
    ? { system, temperature: "°F", wind_speed: "mph", precipitation: "in" }
    : { system, temperature: "°C", wind_speed: "km/h", precipitation: "mm" };
}

export function cacheKey(q: ForecastQuery): string {
  return `${q.latitude.toFixed(2)},${q.longitude.toFixed(2)}|${q.timezone}|${q.units}`;
}

export function buildUrl(q: ForecastQuery, apiKey?: string): string {
  const p = new URLSearchParams({
    latitude: q.latitude.toFixed(4),
    longitude: q.longitude.toFixed(4),
    timezone: q.timezone,
    forecast_days: "5",
    // 7 current + 7 daily = 14 variables (> 10 counts as >1 API call; accepted for this feature).
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
  });
  if (q.units === "imperial") {
    p.set("temperature_unit", "fahrenheit");
    p.set("wind_speed_unit", "mph");
    p.set("precipitation_unit", "inch");
  }
  if (apiKey) p.set("apikey", apiKey);
  return `${apiKey ? COMMERCIAL_BASE_URL : FREE_BASE_URL}?${p}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const invalid = (what: string) => new OpenMeteoError("invalid_response", `invalid response: ${what}`);

/** Validates the raw JSON and maps it to our typed shape. Throws OpenMeteoError(invalid_response). */
export function parseForecast(raw: unknown, units: UnitSystem): Forecast {
  if (!isObj(raw)) throw invalid("not an object");
  const c = raw.current;
  const d = raw.daily;
  if (!isObj(c)) throw invalid("current missing");
  if (!isObj(d)) throw invalid("daily missing");
  if (!isStr(c.time)) throw invalid("current.time");
  for (const k of ["temperature_2m", "apparent_temperature", "relative_humidity_2m", "precipitation", "weather_code", "wind_speed_10m"]) {
    if (!isNum(c[k])) throw invalid(`current.${k}`);
  }
  if (c.is_day !== 0 && c.is_day !== 1) throw invalid("current.is_day");

  const time = d.time;
  if (!Array.isArray(time) || time.length === 0 || time.length > 16 || !time.every(isStr)) throw invalid("daily.time");
  const arr = (k: string, ok: (v: unknown) => boolean, nullable = false): unknown[] => {
    const a = d[k];
    if (!Array.isArray(a) || a.length !== time.length) throw invalid(`daily.${k}`);
    if (!a.every((v) => ok(v) || (nullable && v === null))) throw invalid(`daily.${k} values`);
    return a;
  };
  const wc = arr("weather_code", isNum) as number[];
  const tmax = arr("temperature_2m_max", isNum) as number[];
  const tmin = arr("temperature_2m_min", isNum) as number[];
  const pop = arr("precipitation_probability_max", isNum, true) as (number | null)[];
  const sunrise = arr("sunrise", isStr) as string[];
  const sunset = arr("sunset", isStr) as string[];

  const isDay = c.is_day === 1;
  const cw = describeWeatherCode(c.weather_code as number, isDay);
  return {
    units: unitLabels(units),
    current: {
      time: c.time,
      temperature: c.temperature_2m as number,
      apparent_temperature: c.apparent_temperature as number,
      relative_humidity: c.relative_humidity_2m as number,
      precipitation: c.precipitation as number,
      weather_code: c.weather_code as number,
      label: cw.label,
      icon: cw.icon,
      wind_speed: c.wind_speed_10m as number,
      is_day: isDay,
    },
    daily: (time as string[]).map((date, i) => {
      const w = describeWeatherCode(wc[i]);
      return {
        date,
        weather_code: wc[i],
        label: w.label,
        icon: w.icon,
        temperature_max: tmax[i],
        temperature_min: tmin[i],
        precipitation_probability_max: pop[i],
        sunrise: sunrise[i],
        sunset: sunset[i],
      };
    }),
  };
}

// ---------------------------------------------------------------- client with cache
export interface ClientOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  ttlMs?: number;
  timeoutMs?: number;
  /** undefined => read OPEN_METEO_API_KEY from the environment per call. */
  apiKey?: string | null;
}

interface Entry { at: number; forecast: Forecast }

export function createOpenMeteoClient(opts: ClientOptions = {}) {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = opts.now ?? Date.now;
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // NOTE: per-instance memory. Netlify may run several function instances and recycles them,
  // so this is a best-effort cache that reduces (not guarantees) upstream calls.
  const cache = new Map<string, Entry>();

  async function fetchFresh(q: ForecastQuery): Promise<Forecast> {
    const apiKey = opts.apiKey === undefined ? getOpenMeteoApiKey() : (opts.apiKey ?? undefined);
    let res: Response;
    try {
      res = await fetchImpl(buildUrl(q, apiKey), { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || name === "AbortError") throw new OpenMeteoError("timeout", `timed out after ${timeoutMs} ms`);
      throw new OpenMeteoError("network", `network error: ${name || "unknown"}`);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new OpenMeteoError(res.ok ? "invalid_response" : "upstream_status", `HTTP ${res.status} with non-JSON body`, res.status);
    }
    if (!res.ok || (isObj(body) && body.error === true)) {
      // The API's `reason` can contain internal type names: keep it in the server log only.
      const reason = isObj(body) && typeof body.reason === "string" ? body.reason.slice(0, 200) : "no reason";
      if (res.status === 429) throw new OpenMeteoError("rate_limited", `HTTP 429: ${reason}`, 429);
      if (res.status === 400) throw new OpenMeteoError("bad_request", `HTTP 400: ${reason}`, 400);
      throw new OpenMeteoError("upstream_status", `HTTP ${res.status}: ${reason}`, res.status);
    }
    return parseForecast(body, q.units);
  }

  async function getForecast(q: ForecastQuery): Promise<ForecastResult> {
    if (!(q.latitude >= -90 && q.latitude <= 90 && q.longitude >= -180 && q.longitude <= 180)) {
      throw new OpenMeteoError("bad_request", "coordinates out of range");
    }
    const key = cacheKey(q);
    const hit = cache.get(key);
    const t = now();
    if (hit && t - hit.at < ttlMs) {
      return { forecast: hit.forecast, fetchedAt: new Date(hit.at).toISOString(), cached: true, stale: false };
    }
    try {
      const forecast = await fetchFresh(q);
      if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
      cache.delete(key);
      cache.set(key, { at: t, forecast });
      return { forecast, fetchedAt: new Date(t).toISOString(), cached: false, stale: false };
    } catch (err) {
      if (hit && t - hit.at < MAX_STALE_MS) {
        return { forecast: hit.forecast, fetchedAt: new Date(hit.at).toISOString(), cached: true, stale: true };
      }
      throw err;
    }
  }

  return { getForecast, clearCache: () => cache.clear(), cacheSize: () => cache.size };
}

/** Shared per-instance client used by the Netlify Function. */
export const defaultClient = createOpenMeteoClient();
