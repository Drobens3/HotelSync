import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { property } from "../test/fixtures";

// MOCKED: supabase client, auth context and the Phase 10 data layer (no network). RPC behaviour is tested in SQL.
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
const auth = vi.hoisted(() => ({ role: "manager" as string }));
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ selectedProperty: property, selectedOrg: { organization_id: "o-1", role: auth.role }, user: { id: "me-0001" } }),
}));
const data = vi.hoisted(() => ({
  listWorkOrders: vi.fn(), listMembers: vi.fn(), createWorkOrder: vi.fn(), assignWorkOrder: vi.fn(), updateWorkOrderStatus: vi.fn(),
  listInventory: vi.fn(), recordInventoryMovement: vi.fn(), createInventoryItem: vi.fn(), updateInventoryItem: vi.fn(),
  listShifts: vi.fn(), getStaffingSummary: vi.fn(), createShift: vi.fn(), cancelShift: vi.fn(),
  getOccupancyForecast: vi.fn(), getAnalyticsReport: vi.fn(),
}));
vi.mock("../lib/opsExpansion", async (orig) => ({ ...(await orig<typeof import("../lib/opsExpansion")>()), ...Object.fromEntries(Object.entries(data).map(([k, f]) => [k, (...a: unknown[]) => f(...a)])) }));
const fetchRooms = vi.hoisted(() => vi.fn());
vi.mock("../lib/data", async (orig) => ({ ...(await orig<typeof import("../lib/data")>()), fetchRooms: (...a: unknown[]) => fetchRooms(...a) }));

import Maintenance from "./Maintenance";
import Inventory from "./Inventory";
import Shifts from "./Shifts";
import Reports, { AnalyticsView } from "./Reports";
import { parseAnalyticsReport } from "../lib/opsExpansion";

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const wo = (x = {}) => ({ id: "w1", room_id: "r1", room_number: "103", title: "Leaking tap", description: null, category: "plumbing", priority: "high", status: "open", reported_by: "other-9999", assigned_to: null, resolution_note: null, created_at: "2026-12-14T08:00:00Z", resolved_at: null, ...x });
const item = (x = {}) => ({ item_id: "i1", sku: "TOWEL-B", name: "Bath towel", unit: "each", category: "linen", reorder_level: 20, par_level: 80, active: true, on_hand: 12, below_reorder: true, to_par: 68, last_movement_at: null, ...x });

beforeEach(() => {
  Object.values(data).forEach((f) => f.mockReset());
  fetchRooms.mockReset().mockResolvedValue([{ id: "r1", number: "103", floor: 1, status: "available", type_code: null, type_name: null }]);
  data.listMembers.mockResolvedValue([{ user_id: "me-0001", role: "manager" }, { user_id: "hk-0002", display_name: "Liam Chen", role: "housekeeping" }, { user_id: "va-0003", role: "viewer" }]);
  auth.role = "manager";
});

describe("Maintenance", () => {
  it("shows loading then rows, with an empty and an error state", async () => {
    data.listWorkOrders.mockResolvedValueOnce([]);
    const { unmount } = wrap(<Maintenance />);
    expect(screen.getByText("Loading work orders…")).toBeInTheDocument();
    expect(await screen.findByText("No active work orders.")).toBeInTheDocument();
    unmount();
    data.listWorkOrders.mockRejectedValueOnce({ message: "boom" });
    wrap(<Maintenance />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load the work orders.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("creates a work order with the out-of-order flag for a manager and shows the length guidance", async () => {
    data.listWorkOrders.mockResolvedValue([]);
    data.createWorkOrder.mockResolvedValue("w9");
    wrap(<Maintenance />);
    await userEvent.click(await screen.findByRole("button", { name: "New work order" }));
    expect(screen.getAllByText(/Do not enter guest details/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText("Title")).toHaveAttribute("maxlength", "120");
    expect(screen.getByLabelText(/Description/)).toHaveAttribute("maxlength", "2000");
    await userEvent.click(screen.getByRole("button", { name: "Create work order" }));
    expect(await screen.findByText("Enter a short title.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Title"), "Leaking tap");
    await userEvent.selectOptions(screen.getByLabelText("Room (optional)"), "r1");
    await userEvent.click(screen.getByLabelText("Take the room out of order"));
    await userEvent.click(screen.getByRole("button", { name: "Create work order" }));
    expect(data.createWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ propertyId: property.id, roomId: "r1", title: "Leaking tap", takeRoomOutOfOrder: true }));
    expect(await screen.findByText("Work order created.")).toBeInTheDocument();
  });

  it("disables the out-of-order control for housekeeping with an explanation and never sends the flag", async () => {
    auth.role = "housekeeping";
    data.listWorkOrders.mockResolvedValue([]);
    data.createWorkOrder.mockResolvedValue("w9");
    wrap(<Maintenance />);
    await userEvent.click(await screen.findByRole("button", { name: "New work order" }));
    const box = screen.getByLabelText("Take the room out of order");
    expect(box).toBeDisabled();
    expect(screen.getByText(/Housekeeping cannot take a room out of order/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Title"), "Broken lamp");
    await userEvent.click(screen.getByRole("button", { name: "Create work order" }));
    expect(data.createWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ takeRoomOutOfOrder: false }));
  });

  it("viewer sees the list but no create button; status hint is shown after a transition", async () => {
    auth.role = "viewer";
    data.listWorkOrders.mockResolvedValue([wo()]);
    const { unmount } = wrap(<Maintenance />);
    expect(await screen.findByTestId("wo-row")).toHaveTextContent("Leaking tap");
    expect(screen.queryByRole("button", { name: "New work order" })).toBeNull();
    unmount();

    auth.role = "manager";
    data.listWorkOrders.mockResolvedValue([wo({ status: "in_progress" })]);
    data.updateWorkOrderStatus.mockResolvedValue({ id: "w1", status: "resolved", previous_status: "in_progress", room_id: "r1", room_status: "out_of_order", other_open_work_orders_for_room: 0, hint: "Room 103 is still out of order. Return it to service with update_room_status when it is ready." });
    wrap(<Maintenance />);
    await userEvent.click(await screen.findByRole("button", { name: /Manage/ }));
    await userEvent.selectOptions(screen.getByLabelText("Move to"), "resolved");
    await userEvent.click(screen.getByRole("button", { name: "Update status" }));
    expect(data.updateWorkOrderStatus).toHaveBeenCalledWith("w1", "resolved", "");
    expect(await screen.findByText(/Room 103 is still out of order/)).toBeInTheDocument();
  });

  it("only owners and managers can assign; front desk may change only own orders", async () => {
    auth.role = "front_desk";
    data.listWorkOrders.mockResolvedValue([wo()]);
    wrap(<Maintenance />);
    await userEvent.click(await screen.findByRole("button", { name: /Details/ }));
    expect(screen.queryByLabelText("Assign to")).toBeNull();
    expect(screen.getByText(/Only owners and managers can assign/)).toBeInTheDocument();
    expect(screen.getByText(/only of work orders you reported or that are assigned to you/)).toBeInTheDocument();
  });
});

describe("Inventory", () => {
  it("highlights low stock with text and records a movement with an idempotency key", async () => {
    data.listInventory.mockResolvedValue([item(), item({ item_id: "i2", sku: "SOAP", name: "Soap", on_hand: 90, below_reorder: false, to_par: 0 })]);
    data.recordInventoryMovement.mockResolvedValue({ movement_id: "m", item_id: "i1", on_hand: 112, below_reorder: false, replayed: false });
    wrap(<Inventory />);
    const rows = await screen.findAllByTestId("inv-row");
    expect(rows[0]).toHaveAttribute("data-low", "true");
    expect(within(rows[0]).getByText("Low stock")).toBeInTheDocument();
    expect(rows[1]).toHaveAttribute("data-low", "false");
    expect(screen.getByTestId("low-summary")).toHaveTextContent("1 item is at or below the reorder level.");

    await userEvent.click(within(rows[0]).getByRole("button", { name: /Record movement/ }));
    await userEvent.selectOptions(screen.getByLabelText("Reason"), "receipt");
    await userEvent.click(screen.getByRole("button", { name: "Record movement" }));
    expect(await screen.findByText("Enter a whole number from 1 to 1,000,000.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Quantity/), "100");
    await userEvent.type(screen.getByLabelText(/Unit cost/), "2.50");
    await userEvent.click(screen.getByRole("button", { name: "Record movement" }));
    const call = data.recordInventoryMovement.mock.calls[0][0];
    expect(call).toMatchObject({ itemId: "i1", delta: 100, reason: "receipt", unitCostMinor: 250 });
    expect(typeof call.key).toBe("string");
    expect(call.key.length).toBeGreaterThan(10);
    expect(await screen.findByText(/on hand: 112/)).toBeInTheDocument();
  });

  it("reuses the same key when a failed submission is retried unchanged", async () => {
    data.listInventory.mockResolvedValue([item()]);
    data.recordInventoryMovement.mockRejectedValueOnce({ message: "Failed to fetch" }).mockResolvedValue({ movement_id: "m", item_id: "i1", on_hand: 5, below_reorder: false, replayed: true });
    wrap(<Inventory />);
    await userEvent.click(await screen.findByRole("button", { name: /Record movement/ }));
    await userEvent.type(screen.getByLabelText(/Quantity/), "3");
    await userEvent.click(screen.getByRole("button", { name: "Record movement" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the server");
    await userEvent.click(screen.getByRole("button", { name: "Record movement" }));
    expect(await screen.findByText(/already recorded/)).toBeInTheDocument();
    const [a, b] = data.recordInventoryMovement.mock.calls.map((c) => c[0].key);
    expect(a).toBe(b);
  });

  it("housekeeping can only record usage and cannot add or edit items", async () => {
    auth.role = "housekeeping";
    data.listInventory.mockResolvedValue([item()]);
    wrap(<Inventory />);
    expect(await screen.findByRole("button", { name: /Record usage/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add item" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Record usage/ }));
    const reason = screen.getByLabelText("Reason") as HTMLSelectElement;
    expect([...reason.options].map((o) => o.value)).toEqual(["usage"]);
    expect(screen.queryByLabelText(/Unit cost/)).toBeNull();
    expect(document.body.textContent ?? "").not.toMatch(/unit cost|cost in/i);
  });

  it("validates a new item (par at least reorder, SKU shape) before calling the database", async () => {
    data.listInventory.mockResolvedValue([]);
    data.createInventoryItem.mockResolvedValue("i9");
    wrap(<Inventory />);
    expect(await screen.findByText("No inventory items yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add item" }));
    await userEvent.type(screen.getByLabelText("SKU"), "bad sku!");
    await userEvent.type(screen.getByLabelText("Name"), "Towel");
    await userEvent.clear(screen.getByLabelText("Reorder level"));
    await userEvent.type(screen.getByLabelText("Reorder level"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(await screen.findByText(/Use 1 to 40 letters/)).toBeInTheDocument();
    expect(screen.getByText("Par level must be at least the reorder level.")).toBeInTheDocument();
    expect(data.createInventoryItem).not.toHaveBeenCalled();
  });
});

describe("Shifts", () => {
  const summary = { date: "2026-12-14", departments: Object.fromEntries(["front_desk", "housekeeping", "maintenance", "management", "food_beverage", "other"].map((d) => [d, { staff: 1, shifts: 1, scheduled_minutes: 480 }])), total_staff: 6, housekeeping: { scheduled_staff: 1, open_clean_tasks: 4, in_progress_clean_tasks: 1, dirty_rooms: 3, departures_expected: 5, departures_remaining: 2, stayovers: 9, tasks_per_scheduled_housekeeper: 5 } };
  const shift = { shift_id: "s1", user_id: "hk-0002", department: "housekeeping", shift_date: "2026-12-14", starts_at: "07:00", ends_at: "15:00", overnight: false, status: "scheduled", note: null };

  it("lists shifts and the staffing summary; manager can cancel with a confirmation", async () => {
    data.listShifts.mockResolvedValue([shift]);
    data.getStaffingSummary.mockResolvedValue(summary);
    data.cancelShift.mockResolvedValue(undefined);
    wrap(<Shifts />);
    expect(await screen.findByTestId("shift-row")).toHaveTextContent("07:00-15:00");
    expect(await screen.findByTestId("staffing-summary")).toHaveTextContent("Total staff");
    expect(screen.getByText("Tasks per scheduled housekeeper").nextSibling).toHaveTextContent("5");
    await userEvent.click(screen.getByRole("button", { name: /Cancel shift/ }));
    expect(data.cancelShift).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Confirm cancel/ }));
    expect(data.cancelShift).toHaveBeenCalledWith("s1");
    expect(await screen.findByText("Shift cancelled.")).toBeInTheDocument();
  });

  it("non-managers get no create or cancel controls", async () => {
    auth.role = "front_desk";
    data.listShifts.mockResolvedValue([shift]);
    data.getStaffingSummary.mockResolvedValue(summary);
    wrap(<Shifts />);
    await screen.findByTestId("shift-row");
    expect(screen.queryByRole("button", { name: "New shift" })) .toBeNull();
    expect(screen.queryByRole("button", { name: /Cancel shift/ })).toBeNull();
    expect(screen.getByText(/own shifts only/)).toBeInTheDocument();
  });

  it("validates a new shift before calling the database and shows the empty state", async () => {
    data.listShifts.mockResolvedValue([]);
    data.getStaffingSummary.mockResolvedValue(summary);
    data.createShift.mockResolvedValue("s2");
    wrap(<Shifts />);
    expect(await screen.findByText("No shifts in this range.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New shift" }));
    await userEvent.click(screen.getByRole("button", { name: "Schedule shift" }));
    expect(await screen.findByText("Choose a staff member.")).toBeInTheDocument();
    expect(data.createShift).not.toHaveBeenCalled();
    await userEvent.selectOptions(screen.getByLabelText("Staff member"), "hk-0002");
    await userEvent.click(screen.getByRole("button", { name: "Schedule shift" }));
    expect(data.createShift).toHaveBeenCalledWith(expect.objectContaining({ userId: "hk-0002", start: "07:00", end: "15:00" }));
  });
});

describe("Reports", () => {
  const forecastRow = { stay_date: "2026-12-14", sellable_rooms: 10, otb_room_nights: 6, otb_occupancy_pct: 60, arrivals: 2, departures: 1, pickup_avg_additional: 1.5, history_samples: 4, no_history: false, pickup_estimate_room_nights: 8, pickup_estimate_occupancy_pct: 80, otb_revenue_minor: 120000, projected_revenue_minor: 160050 };
  const report = parseAnalyticsReport({
    property: { currency: "USD" }, from: "2026-12-01", to: "2026-12-02", days: 2, sellable_rooms: 10,
    totals: { available_room_nights: 20, room_nights_sold: 5, occupancy_pct: 25, room_revenue_minor: 62550, adr_minor: 12510, revpar_minor: 3127, bookings: 3, cancellations: 1, cancellation_rate_pct: 33.3, no_shows: 0, average_length_of_stay: 2 },
    by_day: [{ date: "2026-12-01", room_nights_sold: 2, sellable_rooms: 10, occupancy_pct: 20, room_revenue_minor: 25000, adr_minor: 12500, revpar_minor: 2500 }],
    by_room_type: [{ room_type_id: "t", code: "STQ", name: "Standard Queen", sellable_rooms: 5, room_nights_sold: 3, occupancy_pct: 30, room_revenue_minor: 30000, adr_minor: 10000, revpar_minor: 3000 }],
    by_source: [{ source: "walk_in", bookings: 3, cancellations: 1, room_nights_sold: 5, room_revenue_minor: 62550, adr_minor: 12510, revenue_share_pct: 100 }],
  });

  it("labels the forecast as an estimate and formats minor units", async () => {
    data.getOccupancyForecast.mockResolvedValue([forecastRow]);
    data.getAnalyticsReport.mockResolvedValue(report);
    wrap(<Reports />);
    expect(screen.getByRole("heading", { name: "Occupancy forecast" })).toBeInTheDocument();
    expect(screen.getAllByText("Estimate").length).toBeGreaterThan(0);
    const row = await screen.findByTestId("forecast-row");
    expect(row).toHaveTextContent("$1,200.00");
    expect(row).toHaveTextContent("$1,600.50");
    expect(row).toHaveTextContent("80%");
    expect(screen.getByRole("columnheader", { name: "Projected revenue (estimate)" })).toBeInTheDocument();
    expect(await screen.findByTestId("an-revenue")).toHaveTextContent("$625.50");
    expect(data.getOccupancyForecast).toHaveBeenCalledWith(property.id, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 30);
  });

  it("renders totals, by day, by room type and by source from the report", () => {
    render(<AnalyticsView data={report} />);
    expect(screen.getByTestId("an-adr")).toHaveTextContent("$125.10");
    expect(screen.getByTestId("an-occupancy")).toHaveTextContent("25%");
    expect(screen.getByTestId("an-cancellations")).toHaveTextContent("33.3% of bookings");
    expect(within(screen.getByTestId("an-by-type")).getByText("Standard Queen")).toBeInTheDocument();
    expect(within(screen.getByTestId("an-by-source")).getByText("Walk-in")).toBeInTheDocument();
    expect(within(screen.getByTestId("an-by-day")).getByText(/Dec 1, 2026/)).toBeInTheDocument();
  });

  it("front desk sees the forecast but not the analytics report; errors show a retry", async () => {
    auth.role = "front_desk";
    data.getOccupancyForecast.mockRejectedValue({ message: "boom" });
    wrap(<Reports />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load the forecast.");
    expect(screen.getByText(/available to owners, managers, accountants and viewers/)).toBeInTheDocument();
    expect(data.getAnalyticsReport).not.toHaveBeenCalled();
  });
});
