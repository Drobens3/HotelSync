import { useCallback, useEffect, useId, useState } from "react";
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudRainWind, CloudSnow, CloudSun, Moon, Snowflake, Sun,
  type LucideIcon,
} from "lucide-react";
import { Alert, Button, Card, Loading } from "./ui";
import { fetchWeather, WeatherError, type WeatherData } from "../lib/weather";

const ICONS: Record<string, LucideIcon> = {
  "clear-day": Sun, "clear-night": Moon, "partly-cloudy-day": CloudSun, "partly-cloudy-night": CloudMoon, cloudy: Cloud,
  fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, "freezing-rain": Snowflake, snow: CloudSnow,
  "rain-showers": CloudRainWind, "snow-showers": CloudSnow, thunderstorm: CloudLightning,
};

export function WeatherIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Cloud;
  return <Icon className={className} aria-hidden="true" />; // decorative: the text label always accompanies it
}

const deg = (n: number) => `${Math.round(n)}°`;

function dayName(date: string, index: number): string {
  if (index === 0) return "Today";
  const d = new Date(`${date}T00:00:00Z`); // date-only value: format in UTC so it never shifts a day
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}

function asOf(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  } catch {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
}

export function Attribution({ text = "Weather data by Open-Meteo.com", url = "https://open-meteo.com/" }: { text?: string; url?: string }) {
  return (
    <p className="text-sm text-muted">
      <a href={url} target="_blank" rel="noopener noreferrer">
        {text}
      </a>{" "}
      (CC BY 4.0)
    </p>
  );
}

export function WeatherView({ data }: { data: WeatherData }) {
  const { current: c, units: u } = data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <WeatherIcon name={c.icon} className="size-12 text-brand" />
        <div>
          <p className="text-4xl font-semibold" data-testid="weather-temp">
            {deg(c.temperature)}
            <span className="sr-only"> degrees {u.system === "imperial" ? "Fahrenheit" : "Celsius"}</span>
          </p>
          <p className="text-base font-medium" data-testid="weather-label">{c.label}</p>
        </div>
        <dl className="ml-auto grid grid-cols-3 gap-x-6 gap-y-1 text-sm">
          <div><dt className="text-muted">Feels like</dt><dd>{deg(c.apparent_temperature)}</dd></div>
          <div><dt className="text-muted">Humidity</dt><dd>{Math.round(c.relative_humidity)}%</dd></div>
          <div><dt className="text-muted">Wind</dt><dd>{Math.round(c.wind_speed)} {u.wind_speed}</dd></div>
        </dl>
      </div>

      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="5-day forecast" data-testid="weather-daily">
        {data.daily.map((d, i) => (
          <li key={d.date} className="min-w-0 rounded-xl bg-surface-2 p-2 text-center text-sm [overflow-wrap:anywhere]">
            <p className="font-medium">{dayName(d.date, i)}</p>
            <WeatherIcon name={d.icon} className="mx-auto my-1 size-6 text-brand" />
            <p>{d.label}</p>
            <p>
              <span className="font-semibold">{deg(d.temperature_max)}</span>{" "}
              <span className="text-muted"><span className="sr-only">low </span>{deg(d.temperature_min)}</span>
            </p>
            {d.precipitation_probability_max !== null && <p className="text-muted">Rain {d.precipitation_probability_max}%</p>}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Attribution text={data.attribution.text} url={data.attribution.url} />
        <p className="text-sm text-muted">
          {data.stale ? "Showing older data (provider unreachable), as of " : "Updated "}
          {asOf(data.fetched_at, data.location.timezone)}
        </p>
      </div>
    </div>
  );
}

type State =
  | { status: "loading" }
  | { status: "ready"; data: WeatherData }
  | { status: "error"; kind: "unavailable" | "upstream" | "no_coordinates" | "not_found" | "auth" };

const MESSAGES: Record<string, string> = {
  unavailable: "Weather service unavailable. It may not be running in this environment. Try again later.",
  upstream: "The weather provider could not be reached. No weather is shown rather than guessing. Try again shortly.",
  not_found: "Weather is unavailable: this property was not found.",
  auth: "Sign in again to load the weather.",
};

export default function WeatherCard({ propertyId }: { propertyId: string | null | undefined }) {
  const headingId = useId();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!propertyId) return;
    const ctrl = new AbortController();
    setState({ status: "loading" });
    fetchWeather(propertyId, ctrl.signal)
      .then((data) => setState({ status: "ready", data }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setState({ status: "error", kind: err instanceof WeatherError ? err.kind : "unavailable" });
      });
    return () => ctrl.abort();
  }, [propertyId, attempt]);

  return (
    <Card>
      <div role="group" aria-labelledby={headingId} data-testid="weather-card">
        <h2 id={headingId} className="mb-3 text-lg font-semibold">Weather</h2>
        {!propertyId ? (
          <p className="text-muted">Select a property to see its weather.</p>
        ) : state.status === "loading" ? (
          <Loading label="Loading weather…" />
        ) : state.status === "ready" ? (
          <WeatherView data={state.data} />
        ) : state.kind === "no_coordinates" ? (
          <div className="space-y-2">
            <p>No location is set for this property, so there is no weather to show.</p>
            <p className="text-sm text-muted">Add latitude and longitude in Settings.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <Alert tone={state.kind === "unavailable" || state.kind === "upstream" ? "warn" : "error"}>
              {MESSAGES[state.kind]}
            </Alert>
            {(state.kind === "unavailable" || state.kind === "upstream") && (
              <Button variant="secondary" onClick={retry}>Retry</Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
