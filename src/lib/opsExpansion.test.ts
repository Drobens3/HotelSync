import { beforeEach, describe, expect, it, vi } from "vitest";

// MOCKED: supabase client (no network). Real RPC behaviour is covered by supabase/tests/41_operations_expansion.sql.
const rpc = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ supabase: { rpc }, isConfigured: true }));

import {
  addDays, allowedReasons, canChangeWorkOrderStatus, createKeyHolder, createWorkOrder, getAnalyticsReport, getOccupancyForecast, listInventory, memberLabel,
  nextWorkOrderStatuses, parseAnalyticsReport, parseLevel, parseQuantity, parseStaffingSummary, recordInventoryMovement, shiftMinutes, signedDelta,
  updateWorkOrderStatus, validateRange, validateShiftTimes,
} from "./opsExpansion";
import { friendlyOpError } from "./opErrors";
import { canRecordInventory, canReadAnalytics, canReadForecast, canTakeRoomOutOfOrder } from "./roles";

beforeEach(() => rpc.mockReset());

describe("work order rules", () => {
  it("mirrors the database transition table", () => {
    expect(nextWorkOrderStatuses("open")).toEqual(["in_progress", "on_hold", "cancelled"]);
    expect(nextWorkOrderStatuses("in_progress")).toEqual(["on_hold", "resolved"]);
    expect(nextWorkOrderStatuses("on_hold")).toEqual(["in_progress", "cancelled"]);
    expect(nextWorkOrderStatuses("resolved")).toEqual([]);
    expect(nextWorkOrderStatuses("cancelled")).toEqual([]);
  });
  it("status changes: managers any open order, front desk and housekeeping only their own", () => {
    const wo = { reported_by: "u1", assigned_to: "u2", status: "open" as const };
    expect(canChangeWorkOrderStatus("manager", "x", wo)).toBe(true);
    expect(canChangeWorkOrderStatus("housekeeping", "u1", wo)).toBe(true);
    expect(canChangeWorkOrderStatus("housekeeping", "u2", wo)).toBe(true);
    expect(canChangeWorkOrderStatus("housekeeping", "u3", wo)).toBe(false);
    expect(canChangeWorkOrderStatus("viewer", "u1", wo)).toBe(false);
    expect(canChangeWorkOrderStatus("owner", "x", { ...wo, status: "resolved" as const })).toBe(false);
  });
  it("housekeeping cannot take a room out of order; front desk can", () => {
    expect(canTakeRoomOutOfOrder("housekeeping")).toBe(false);
    expect(canTakeRoomOutOfOrder("front_desk")).toBe(true);
  });
  it("create_work_order never sends the out-of-order flag as undefined and trims text", async () => {
    rpc.mockResolvedValue({ data: "wo-1", error: null });
    await createWorkOrder({ propertyId: "p", roomId: null, title: " Leak ", description: "  ", category: "plumbing", priority: "high", takeRoomOutOfOrder: false });
    expect(rpc).toHaveBeenCalledWith("create_work_order", {
      p_property_id: "p", p_room_id: null, p_title: "Leak", p_description: null, p_category: "plumbing", p_priority: "high", p_take_room_out_of_order: false,
    });
  });
  it("update_work_order_status returns the hint", async () => {
    rpc.mockResolvedValue({ data: { id: "w", status: "resolved", previous_status: "in_progress", room_id: "r", room_status: "out_of_order", other_open_work_orders_for_room: 0, hint: "Room 103 is still out of order." }, error: null });
    const r = await updateWorkOrderStatus("w", "resolved", " done ");
    expect(r.hint).toBe("Room 103 is still out of order.");
    expect(rpc).toHaveBeenCalledWith("update_work_order_status", { p_id: "w", p_status: "resolved", p_note: "done" });
  });
  it("throws the database error so friendlyOpError can map it", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "room is occupied; cannot take it out of order" } });
    await expect(createWorkOrder({ propertyId: "p", roomId: "r", title: "x", description: "", category: "other", priority: "low", takeRoomOutOfOrder: true })).rejects.toMatchObject({ message: expect.stringContaining("occupied") });
    expect(friendlyOpError({ message: "room is occupied; cannot take it out of order" })).toMatch(/occupied/);
    expect(friendlyOpError({ message: "illegal work order status transition" })).toMatch(/not allowed/);
    expect(friendlyOpError({ message: "insufficient stock" })).toMatch(/not enough stock/);
  });
});

describe("inventory rules", () => {
  it("sign rules follow the movement CHECK", () => {
    expect(signedDelta("receipt", 5, "out")).toBe(5);
    expect(signedDelta("usage", 5, "in")).toBe(-5);
    expect(signedDelta("waste", 2, "in")).toBe(-2);
    expect(signedDelta("adjustment", 3, "in")).toBe(3);
    expect(signedDelta("count", 3, "out")).toBe(-3);
  });
  it("housekeeping may only record usage; accountant and viewer nothing", () => {
    expect(allowedReasons("housekeeping")).toEqual(["usage"]);
    expect(allowedReasons("manager")).toHaveLength(5);
    expect(allowedReasons("accountant")).toEqual([]);
    expect(canRecordInventory("front_desk")).toBe(false);
    expect(canRecordInventory("housekeeping")).toBe(true);
  });
  it("parses quantities and levels as whole numbers within the caps", () => {
    expect(parseQuantity("12")).toEqual({ ok: true, value: 12 });
    for (const bad of ["", "0", "-1", "1.5", "1e3", "1000001", "abc"]) expect(parseQuantity(bad).ok).toBe(false);
    expect(parseLevel("0")).toEqual({ ok: true, value: 0 });
    expect(parseLevel("1000001").ok).toBe(false);
  });
  it("key holder reuses a key for the same inputs and renews it on change or reset", () => {
    let n = 0;
    const h = createKeyHolder(() => `k${++n}`);
    expect(h.keyFor("a")).toBe("k1");
    expect(h.keyFor("a")).toBe("k1");
    expect(h.keyFor("b")).toBe("k2");
    h.reset();
    expect(h.keyFor("b")).toBe("k3");
  });
  it("sends the idempotency key and maps list_inventory rows", async () => {
    rpc.mockResolvedValueOnce({ data: { movement_id: "m", item_id: "i", on_hand: 4, below_reorder: true, replayed: false }, error: null });
    const r = await recordInventoryMovement({ itemId: "i", delta: -2, reason: "usage", note: "", unitCostMinor: null, key: "key-1" });
    expect(r).toMatchObject({ on_hand: 4, below_reorder: true });
    expect(rpc).toHaveBeenCalledWith("record_inventory_movement", { p_item_id: "i", p_delta: -2, p_reason: "usage", p_note: null, p_unit_cost_minor: null, p_idempotency_key: "key-1" });
    rpc.mockResolvedValueOnce({ data: [{ item_id: "i", sku: "TW-1", name: "Towel", unit: "each", category: "linen", reorder_level: 10, par_level: 40, active: true, on_hand: "8", below_reorder: true, to_par: 32, last_movement_at: null }], error: null });
    expect((await listInventory("p"))[0]).toMatchObject({ on_hand: 8, below_reorder: true, to_par: 32 });
  });
});

describe("shifts", () => {
  it("computes minutes with the overnight rule and validates the 16 hour cap", () => {
    expect(shiftMinutes("07:00", "15:00")).toBe(480);
    expect(shiftMinutes("22:00", "06:00")).toBe(480);
    expect(validateShiftTimes("07:00", "07:00")).toMatch(/same time/);
    expect(validateShiftTimes("06:00", "23:00")).toMatch(/16 hours/);
    expect(validateShiftTimes("07:00", "15:00")).toBeNull();
  });
  it("parses the staffing summary and always yields every department", () => {
    const s = parseStaffingSummary({ date: "2026-12-14", departments: { front_desk: { staff: 2, shifts: 2, scheduled_minutes: 960 } }, total_staff: 2, housekeeping: { scheduled_staff: 0, open_clean_tasks: 3, in_progress_clean_tasks: 1, dirty_rooms: 4, departures_expected: 5, departures_remaining: 2, stayovers: 7, tasks_per_scheduled_housekeeper: null } });
    expect(s.departments.food_beverage).toEqual({ staff: 0, shifts: 0, scheduled_minutes: 0 });
    expect(s.housekeeping.tasks_per_scheduled_housekeeper).toBeNull();
    expect(() => parseStaffingSummary("nope")).toThrow();
  });
  it("labels members by display name, falling back to role and short id", () => {
    const members = [{ user_id: "aaaa-1234", role: "manager" as const }, { user_id: "bbbb-5678", display_name: "Maya Torres", role: "housekeeping" as const }];
    expect(memberLabel("bbbb-5678", members, "me", (r) => r)).toBe("Maya Torres · housekeeping");
    expect(memberLabel("me", members, "me", (r) => r)).toBe("You");
    expect(memberLabel("aaaa-1234", members, "me", (r) => r)).toBe("manager ·1234");
    expect(memberLabel(null, members, "me", (r) => r)).toBe("Unassigned");
  });
});

describe("reports", () => {
  it("date helpers and the 366 day range", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(validateRange("2026-01-01", "2026-12-31")).toBeNull();
    expect(validateRange("2026-01-01", "2027-01-02")).toMatch(/366/);
    expect(validateRange("2026-02-01", "2026-01-01")).toMatch(/not be after/);
  });
  it("role visibility of reports", () => {
    expect(canReadForecast("front_desk")).toBe(true);
    expect(canReadAnalytics("front_desk")).toBe(false);
    expect(canReadForecast("housekeeping")).toBe(false);
    expect(canReadAnalytics("accountant")).toBe(true);
  });
  it("keeps money as integer minor units and reads the currency from the report", () => {
    const r = parseAnalyticsReport({
      property: { currency: "EUR" }, from: "2026-12-01", to: "2026-12-02", days: 2, sellable_rooms: 10,
      totals: { available_room_nights: 20, room_nights_sold: 5, occupancy_pct: 25, room_revenue_minor: 62500, adr_minor: 12500, revpar_minor: 3125, bookings: 3, cancellations: 1, cancellation_rate_pct: 33.3, no_shows: 0, average_length_of_stay: 2 },
      by_day: [{ date: "2026-12-01", room_nights_sold: 2, sellable_rooms: 10, occupancy_pct: 20, room_revenue_minor: "25000", adr_minor: 12500, revpar_minor: 2500 }],
      by_room_type: [], by_source: [{ source: "direct", bookings: 3, cancellations: 1, room_nights_sold: 5, room_revenue_minor: 62500, adr_minor: 12500, revenue_share_pct: 100 }],
    });
    expect(r.currency).toBe("EUR");
    expect(r.by_day[0].room_revenue_minor).toBe(25000);
    expect(Number.isInteger(r.totals.room_revenue_minor)).toBe(true);
    expect(() => parseAnalyticsReport(null)).toThrow();
  });
  it("calls the report RPCs with named parameters", async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    await getOccupancyForecast("p", "2026-12-14", 30);
    expect(rpc).toHaveBeenCalledWith("get_occupancy_forecast", { p_property_id: "p", p_from: "2026-12-14", p_days: 30 });
    rpc.mockResolvedValueOnce({ data: { totals: {}, property: { currency: "USD" } }, error: null });
    await getAnalyticsReport("p", "2026-12-01", "2026-12-14");
    expect(rpc).toHaveBeenLastCalledWith("get_analytics_report", { p_property_id: "p", p_from: "2026-12-01", p_to: "2026-12-14" });
  });
});
