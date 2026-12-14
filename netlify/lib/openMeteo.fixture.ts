// MOCK fixture: shape recorded from a real response in docs/research/open-meteo.md (values trimmed/edited). Test use only.
export const rawFixture = () => ({
  latitude: 25.814812, longitude: -80.12985, timezone: "America/New_York",
  current: { time: "2026-12-13T21:45", interval: 900, temperature_2m: 76.6, apparent_temperature: 77.6, relative_humidity_2m: 86,
    precipitation: 0, weather_code: 3, wind_speed_10m: 19.2, is_day: 0 },
  daily: { time: ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"],
    weather_code: [3, 3, 80, 0, 95], temperature_2m_max: [80.4, 80.8, 79.7, 78, 77], temperature_2m_min: [73.6, 76.2, 66.7, 65, 66],
    precipitation_probability_max: [21, 26, 92, null, 40],
    sunrise: ["2026-12-13T06:58", "2026-12-14T06:58", "2026-12-15T06:59", "2026-12-16T06:59", "2026-12-17T07:00"],
    sunset: ["2026-12-13T17:31", "2026-12-14T17:31", "2026-12-15T17:31", "2026-12-16T17:32", "2026-12-17T17:32"] },
});
