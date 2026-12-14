// Typed-by-convention weather client: timeout, validation, cache, WMO mapping, units.
// The same module would be imported by netlify/functions/weather.mts.
const WMO = { 0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Depositing rime fog",
  51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle", 61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
  80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers", 95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail" };
export const describeWmo = (code) => WMO[code] ?? `Weather code ${code}`;

export function createWeatherClient({ fetchImpl = fetch, ttlMs = 15 * 60_000, timeoutMs = 5000, now = () => Date.now() } = {}) {
  const cache = new Map();
  return async function getWeather({ lat, lon, timezone, units = "imperial" }) {
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) throw new Error("invalid_coordinates");
    const key = `${lat.toFixed(2)},${lon.toFixed(2)},${timezone},${units}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return { ...hit.data, cache: "hit" };
    const p = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4), timezone, forecast_days: "3",
      current: "temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max" });
    if (units === "imperial") { p.set("temperature_unit", "fahrenheit"); p.set("wind_speed_unit", "mph"); }
    try {
      const res = await fetchImpl(`https://api.open-meteo.com/v1/forecast?${p}`, { signal: AbortSignal.timeout(timeoutMs) });
      const body = await res.json();
      if (!res.ok || body.error) throw new Error(`open_meteo_${res.status}: ${body.reason ?? "unknown"}`);
      if (typeof body.current?.temperature_2m !== "number" || !Array.isArray(body.daily?.time)) throw new Error("invalid_response_shape");
      const data = {
        asOf: body.current.time, timezone: body.timezone,
        current: { temp: body.current.temperature_2m, feelsLike: body.current.apparent_temperature, wind: body.current.wind_speed_10m,
          condition: describeWmo(body.current.weather_code), units: body.current_units },
        daily: body.daily.time.map((d, i) => ({ date: d, high: body.daily.temperature_2m_max[i], low: body.daily.temperature_2m_min[i],
          rainChance: body.daily.precipitation_probability_max[i], condition: describeWmo(body.daily.weather_code[i]) })),
        attribution: "Weather data by Open-Meteo.com (CC BY 4.0)",
      };
      cache.set(key, { at: now(), data });
      return { ...data, cache: "miss" };
    } catch (err) {
      if (hit) return { ...hit.data, cache: "stale", warning: String(err.message) }; // serve stale, never invent
      return { unavailable: true, reason: String(err.name === "TimeoutError" ? "timeout" : err.message) };
    }
  };
}
