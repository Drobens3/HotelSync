import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { dashboardFixture, property } from "../test/fixtures";
import { parseDashboard } from "../lib/data";

// MOCKED: supabase client and data layer (no network in unit tests).
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
const fetchDashboard = vi.fn();
vi.mock("../lib/data", async (orig) => ({ ...(await orig<typeof import("../lib/data")>()), fetchDashboard: (...a: unknown[]) => fetchDashboard(...a) }));
// MOCKED: the weather card makes its own (network) request and has its own tests.
vi.mock("../components/WeatherCard", () => ({ default: () => <div data-testid="weather-mock" /> }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ selectedProperty: property }) }));

import DashboardPage, { DashboardView } from "./Dashboard";

describe("DashboardView (section 5 fixture)", () => {
  it("renders KPIs from minor units", () => {
    render(<DashboardView data={dashboardFixture} />);
    expect(within(screen.getByTestId("kpi-occupancy")).getByText("55.2%")).toBeInTheDocument();
    expect(screen.getByTestId("kpi-in-house-value")).toHaveTextContent("80");
    expect(screen.getByTestId("kpi-arrivals-value")).toHaveTextContent("12 / 20");
    expect(screen.getByTestId("kpi-departures-value")).toHaveTextContent("9 / 18");
    expect(screen.getByTestId("kpi-adr-value")).toHaveTextContent("$154.31");
    expect(screen.getByTestId("kpi-revpar-value")).toHaveTextContent("$85.13");
    expect(screen.getByTestId("kpi-revenue-value")).toHaveTextContent("$12,345.00");
  });
  it("shows every room status with a text label", () => {
    render(<DashboardView data={dashboardFixture} />);
    const list = screen.getByTestId("room-status-breakdown");
    for (const label of ["Available", "Occupied", "Dirty", "Clean", "Inspected", "Out of order", "Out of service"]) {
      expect(within(list).getByText(label)).toBeInTheDocument();
    }
  });
});

describe("parseDashboard", () => {
  it("accepts the contract and rejects garbage", () => {
    expect(parseDashboard(dashboardFixture).in_house).toBe(80);
    expect(() => parseDashboard({ nope: true })).toThrow();
    expect(() => parseDashboard(null)).toThrow();
  });
});

describe("DashboardPage states", () => {
  beforeEach(() => fetchDashboard.mockReset());
  it("loading then data", async () => {
    fetchDashboard.mockResolvedValue(dashboardFixture);
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(screen.getByText("Loading dashboard…")).toBeInTheDocument();
    expect(await screen.findByTestId("kpi-occupancy")).toBeInTheDocument();
    expect(fetchDashboard).toHaveBeenCalledWith("p-1", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });
  it("error state with retry", async () => {
    fetchDashboard.mockRejectedValueOnce(new Error("boom internal")).mockResolvedValue(dashboardFixture);
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load the dashboard.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("kpi-adr")).toBeInTheDocument();
  });
  it("empty state when the property has no rooms", async () => {
    fetchDashboard.mockResolvedValue({ ...dashboardFixture, rooms: { ...dashboardFixture.rooms, total: 0 } });
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByText("This property has no rooms yet.")).toBeInTheDocument();
  });
});
