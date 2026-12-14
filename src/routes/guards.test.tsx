import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { RouterProvider } from "react-router-dom";
import { membership, property } from "../test/fixtures";

// MOCKED: supabase client, data layer and auth context. The REAL route table and guards are used.
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
vi.mock("../lib/data", () => ({
  fetchDashboard: vi.fn(() => new Promise(() => undefined)),
  fetchRooms: vi.fn(() => new Promise(() => undefined)),
  createOrganization: vi.fn(),
  updateDisplayName: vi.fn(),
}));
let state: Record<string, unknown>;
vi.mock("../lib/auth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => state,
}));

import { createMemoryRouter, routes } from "../router";

const base = {
  loading: false, loadError: null, user: null, profile: null, memberships: [], allProperties: [], properties: [],
  selectedOrg: null, selectedProperty: null, isSuperAdmin: false,
  selectOrg: vi.fn(), selectProperty: vi.fn(), refresh: vi.fn(), signOut: vi.fn(),
};
const signedIn = { ...base, user: { id: "u1", email: "a@example.com" }, profile: { id: "u1", display_name: "Ada", platform_role: "user" } };
const member = { ...signedIn, memberships: [membership], allProperties: [property], properties: [property], selectedOrg: membership, selectedProperty: property };

function renderAt(path: string, locState?: unknown) {
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname: path, state: locState }] });
  render(<RouterProvider router={router} />);
  return router;
}

describe("route guards", () => {
  beforeEach(() => {
    state = base;
  });

  it("unauthenticated /dashboard redirects to /login and keeps the return path", async () => {
    const router = renderAt("/dashboard");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
    expect((router.state.location.state as { from: string }).from).toBe("/dashboard");
  });

  it("shows a loading state while the session resolves", () => {
    state = { ...base, loading: true };
    renderAt("/dashboard");
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("signed-in user without membership is sent to /onboarding", async () => {
    state = signedIn;
    const router = renderAt("/rooms");
    expect(await screen.findByRole("heading", { name: "Set up your hotel" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/onboarding");
  });

  it("a failed account load is an error, not onboarding", async () => {
    state = { ...signedIn, loadError: "We could not load your account." };
    const router = renderAt("/dashboard");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not load your account");
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it("signed-in user at /login goes to /dashboard", async () => {
    state = member;
    const router = renderAt("/login");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it("signed-in user at /login with a valid return path goes there", async () => {
    state = member;
    const router = renderAt("/login", { from: "/rooms" });
    expect(await screen.findByRole("heading", { name: "Rooms" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/rooms");
  });

  it.each(["//evil.example", "/\\evil.example", "https://evil.example", 42])("ignores hostile return path %j and goes to /dashboard", async (from) => {
    state = member;
    const router = renderAt("/login", { from });
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it("members without super_admin cannot see /admin and have no Admin nav", async () => {
    state = member;
    const router = renderAt("/admin");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/dashboard");
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("super_admin sees /admin and the Admin nav item, with no dead buttons for the console", async () => {
    state = { ...member, isSuperAdmin: true, profile: { id: "u1", display_name: "Ada", platform_role: "super_admin" } };
    renderAt("/admin");
    expect(await screen.findByText(/Development Agent Console arrives in Phase 6/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Admin" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /console|agents/i })).not.toBeInTheDocument();
  });

  it("unknown routes render the 404 page", async () => {
    renderAt("/does-not-exist");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });

  it("landing is public and carries the fictional-demo footer", async () => {
    renderAt("/");
    expect(await screen.findByText("HotelSync Grand Hotel is a fictional demo property.")).toBeInTheDocument();
  });
});
