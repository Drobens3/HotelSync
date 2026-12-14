import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// MOCKED: supabase session and global fetch (no network in unit tests).
const getSession = vi.fn();
vi.mock("../lib/supabase", () => ({ supabase: { auth: { getSession: () => getSession() } }, isConfigured: true }));

import WeatherCard from "./WeatherCard";

const apiBody = {
  property_id: "p-1",
  location: { latitude: 25.7907, longitude: -80.13, timezone: "America/New_York" },
  units: { system: "imperial", temperature: "°F", wind_speed: "mph", precipitation: "in" },
  current: { time: "2026-12-14T04:30", temperature: 76.6, apparent_temperature: 77.6, relative_humidity: 87, precipitation: 0,
    weather_code: 3, label: "Overcast", icon: "cloudy", wind_speed: 19.8, is_day: false },
  daily: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map((date, i) => ({
    date, weather_code: 3, label: i === 1 ? "Moderate rain" : "Overcast", icon: i === 1 ? "rain" : "cloudy",
    temperature_max: 80 + i, temperature_min: 70 + i, precipitation_probability_max: i === 3 ? null : 30 + i,
    sunrise: `${date}T06:58`, sunset: `${date}T17:31` })),
  attribution: { text: "Weather data by Open-Meteo.com", url: "https://open-meteo.com/", license: "CC BY 4.0" },
  fetched_at: "2026-12-14T09:30:54.737Z",
  cached: false,
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fetchMock = vi.fn();

beforeEach(() => {
  getSession.mockReset().mockResolvedValue({ data: { session: { access_token: "tok.en.value" } } });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("WeatherCard (fetch MOCKED)", () => {
  it("shows loading, then current conditions, the 5-day strip with text labels and attribution", async () => {
    fetchMock.mockResolvedValue(json(200, apiBody));
    render(<WeatherCard propertyId="p-1" />);
    expect(screen.getByText("Loading weather…")).toBeInTheDocument();
    expect(await screen.findByTestId("weather-temp")).toHaveTextContent("77°");
    expect(screen.getByTestId("weather-label")).toHaveTextContent("Overcast");
    const strip = screen.getByRole("list", { name: "5-day forecast" });
    expect(strip.querySelectorAll("li")).toHaveLength(5);
    expect(strip).toHaveTextContent("Moderate rain");
    expect(strip).toHaveTextContent("Today");
    expect(strip).toHaveTextContent("Rain 30%");
    const link = screen.getByRole("link", { name: "Weather data by Open-Meteo.com" });
    expect(link).toHaveAttribute("href", "https://open-meteo.com/");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    // sends the user's token, never anything else
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/weather?property_id=p-1");
    expect((init as RequestInit).headers).toMatchObject({ authorization: "Bearer tok.en.value" });
  });

  it("prompts to select a property when there is none, without fetching", () => {
    render(<WeatherCard propertyId={null} />);
    expect(screen.getByText(/Select a property/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows 'service unavailable' on a 404 (e.g. Vite dev server without Functions) and can retry", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<!doctype html>", { status: 404 }));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/Weather service unavailable/)).toBeInTheDocument();
    expect(screen.queryByTestId("weather-temp")).not.toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(json(200, apiBody));
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByTestId("weather-temp")).toBeInTheDocument();
  });

  it("shows 'service unavailable' when index.html is served with 200 (SPA fallback)", async () => {
    fetchMock.mockResolvedValue(new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html" } }));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/Weather service unavailable/)).toBeInTheDocument();
  });

  it("shows 'service unavailable' on a network error", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/Weather service unavailable/)).toBeInTheDocument();
  });

  it("shows a provider message on 502 and never invents values", async () => {
    fetchMock.mockResolvedValue(json(502, { error: { code: "upstream_error", message: "x" } }));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/weather provider could not be reached/)).toBeInTheDocument();
    expect(screen.queryByTestId("weather-temp")).not.toBeInTheDocument();
  });

  it("shows the empty state on 422 no_coordinates", async () => {
    fetchMock.mockResolvedValue(json(422, { error: { code: "no_coordinates", message: "x" } }));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/No location is set/)).toBeInTheDocument();
  });

  it("rejects a malformed 200 body instead of rendering it", async () => {
    fetchMock.mockResolvedValue(json(200, { current: { temperature: "hot" } }));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/Weather service unavailable/)).toBeInTheDocument();
  });

  it("asks to sign in when there is no session, without calling the API", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    render(<WeatherCard propertyId="p-1" />);
    await waitFor(() => expect(screen.getByText(/Sign in again/)).toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("labels stale data", async () => {
    fetchMock.mockResolvedValue(json(200, { ...apiBody, stale: true, cached: true }));
    render(<WeatherCard propertyId="p-1" />);
    expect(await screen.findByText(/older data/)).toBeInTheDocument();
  });
});
