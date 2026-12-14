import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

// MOCKED: supabase client, data layer, auth context.
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
const createOrganization = vi.fn();
vi.mock("../lib/data", () => ({ createOrganization: (...a: unknown[]) => createOrganization(...a) }));
const refresh = vi.fn();
vi.mock("../lib/auth", () => ({ useAuth: () => ({ memberships: [], refresh, signOut: vi.fn() }) }));

import Onboarding from "./Onboarding";

function setup() {
  render(
    <MemoryRouter initialEntries={["/onboarding"]}>
      <Routes>
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/dashboard" element={<h1>Dashboard page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Onboarding", () => {
  beforeEach(() => {
    createOrganization.mockReset();
    refresh.mockReset().mockResolvedValue(undefined);
  });

  it("defaults: New York, USD, demo data checked", () => {
    setup();
    expect(screen.getByLabelText("Timezone")).toHaveValue("America/New_York");
    expect(screen.getByLabelText("Currency")).toHaveValue("USD");
    expect(screen.getByLabelText(/Load the fictional HotelSync Grand Hotel demo data \(150 rooms\)/)).toBeChecked();
  });

  it("validates required names without calling the server", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Create hotel" }));
    expect(screen.getByLabelText("Organization name")).toHaveAccessibleDescription(/organization name/);
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it("creates the hotel, refreshes memberships and goes to /dashboard", async () => {
    createOrganization.mockResolvedValue("org-1");
    setup();
    await userEvent.type(screen.getByLabelText("Organization name"), "Demo Org");
    await userEvent.type(screen.getByLabelText("Property name"), "Demo Hotel");
    await userEvent.click(screen.getByRole("button", { name: "Create hotel" }));
    expect(createOrganization).toHaveBeenCalledWith({ orgName: "Demo Org", propertyName: "Demo Hotel", timezone: "America/New_York", currency: "USD", withDemoData: true });
    expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a friendly message for the 3-organization limit", async () => {
    createOrganization.mockRejectedValue({ message: "You have reached the maximum of 3 organizations" });
    setup();
    await userEvent.type(screen.getByLabelText("Organization name"), "Fourth Org");
    await userEvent.type(screen.getByLabelText("Property name"), "Hotel");
    await userEvent.click(screen.getByRole("button", { name: "Create hotel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("at most 3 organizations");
  });
});
