import { supabase } from "./supabase";

/** Contract of GET /api/weather (docs/API.md). Validated before use: never render unchecked JSON. */
export interface WeatherUnits { system: "metric" | "imperial"; temperature: string; wind_speed: string; precipitation: string }
export interface WeatherCurrent {
  time: string; temperature: number; apparent_temperature: number; relative_humidity: number; precipitation: number;
  weather_code: number; label: string; icon: string; wind_speed: number; is_day: boolean;
}
export interface WeatherDay {
  date: string; label: string; icon: string; temperature_max: number; temperature_min: number;
  precipitation_probability_max: number | null; sunrise: string; sunset: string;
}
export interface WeatherData {
  property_id: string;
  location: { latitude: number; longitude: number; timezone: string };
  units: WeatherUnits;
  current: WeatherCurrent;
  daily: WeatherDay[];
  attribution: { text: string; url: string; license: string };
  fetched_at: string;
  cached: boolean;
  stale?: boolean;
}

export type WeatherErrorKind = "unavailable" | "upstream" | "no_coordinates" | "not_found" | "auth";
export class WeatherError extends Error {
  readonly kind: WeatherErrorKind;
  constructor(kind: WeatherErrorKind, message: string) {
    super(message);
    this.name = "WeatherError";
    this.kind = kind;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";

export function parseWeather(raw: unknown): WeatherData {
  const bad = () => new WeatherError("unavailable", "Unexpected weather response");
  if (!isObj(raw) || !isObj(raw.current) || !isObj(raw.units) || !isObj(raw.attribution) || !Array.isArray(raw.daily)) throw bad();
  const c = raw.current;
  if (![c.temperature, c.apparent_temperature, c.relative_humidity, c.wind_speed].every(isNum)) throw bad();
  if (!isStr(c.label) || !isStr(c.icon) || typeof c.is_day !== "boolean") throw bad();
  const u = raw.units;
  if (!isStr(u.temperature) || !isStr(u.wind_speed) || (u.system !== "metric" && u.system !== "imperial")) throw bad();
  if (!isStr(raw.attribution.text) || !isStr(raw.attribution.url) || !isStr(raw.fetched_at)) throw bad();
  for (const d of raw.daily) {
    if (!isObj(d) || !isStr(d.date) || !isStr(d.label) || !isStr(d.icon) || !isNum(d.temperature_max) || !isNum(d.temperature_min)) throw bad();
    if (d.precipitation_probability_max !== null && !isNum(d.precipitation_probability_max)) throw bad();
  }
  return raw as unknown as WeatherData;
}

/** Calls the Netlify Function with the user's access token. Throws WeatherError. */
export async function fetchWeather(propertyId: string, signal?: AbortSignal): Promise<WeatherData> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new WeatherError("auth", "Sign in required");

  let res: Response;
  try {
    res = await fetch(`/api/weather?property_id=${encodeURIComponent(propertyId)}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new WeatherError("unavailable", "Weather service unavailable");
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Vite's dev server answers /api/* with index.html (not JSON); a missing Function is a 404.
    throw new WeatherError("unavailable", "Weather service unavailable");
  }
  if (res.ok) return parseWeather(body);

  const code = isObj(body) && isObj(body.error) && isStr(body.error.code) ? body.error.code : "";
  if (res.status === 401) throw new WeatherError("auth", "Sign in required");
  if (res.status === 422 || code === "no_coordinates") throw new WeatherError("no_coordinates", "No coordinates");
  if (res.status === 404 && code === "not_found") throw new WeatherError("not_found", "Property not found");
  if (res.status === 502) throw new WeatherError("upstream", "Weather provider unavailable");
  throw new WeatherError("unavailable", "Weather service unavailable");
}
