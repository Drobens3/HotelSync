import { supabase } from "./supabase";
import type { MemberRole } from "./types";
import { canManageOperations } from "./roles";

/**
 * Phase 10 data access (docs/DATABASE.md "Operations expansion"): work orders, inventory, staff shifts,
 * forecast and analytics. Reads use the signed-in session (RLS applies); writes are RPCs only.
 * Money stays integer minor units; the browser only renders what the database computed.
 */

type Rel<T> = T | T[] | null;
const one = <T,>(v: Rel<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

// ---------- shared: free-text guidance, idempotency ----------
export const NO_GUEST_DETAILS = "Do not enter guest details (names, contact details, card numbers).";
export const LIMITS = {
  woTitle: 120,
  woDescription: 2000,
  woNote: 1000,
  movementNote: 200,
  shiftNote: 200,
  sku: 40,
  itemName: 120,
  unit: 20,
  category: 40,
  level: 1_000_000,
} as const;

/** One idempotency key per distinct submission: reused on retry of the same inputs, renewed when inputs change or after success. */
export function createKeyHolder(make: () => string = () => crypto.randomUUID()) {
  let cur: { sig: string; key: string } | null = null;
  return {
    keyFor(sig: string): string {
      if (!cur || cur.sig !== sig) cur = { sig, key: make() };
      return cur.key;
    },
    reset() {
      cur = null;
    },
  };
}

// ---------- members (staff pickers) ----------
export interface MemberOption {
  user_id: string;
  display_name?: string | null;
  role: MemberRole;
}
/** Same-organization directory (RPC list_organization_members): user id, display name and role only. Profiles stay own-row. */
export async function listMembers(organizationId: string): Promise<MemberOption[]> {
  return check(await supabase.rpc("list_organization_members", { p_organization_id: organizationId })) as MemberOption[];
}
/** Eligible assignees of work orders: owner, manager, front_desk, housekeeping (assign_work_order contract). */
export const isAssignable = (r: MemberRole): boolean => r === "owner" || r === "manager" || r === "front_desk" || r === "housekeeping";
/** "You" for the caller, else "Name · Role" (the role is always shown, so a chosen display name cannot pass as another
 *  member or role); falls back to the role and the last 4 characters of the id when no name is set. */
export function memberLabel(userId: string | null | undefined, members: MemberOption[], me: string | null | undefined, roleName: (r: string) => string): string {
  if (!userId) return "Unassigned";
  if (me && userId === me) return "You";
  const m = members.find((x) => x.user_id === userId);
  const name = m?.display_name?.trim();
  if (name && m) return `${name} · ${roleName(m.role)}`;
  return `${m ? roleName(m.role) : "Staff"} ·${userId.slice(-4)}`;
}

// ---------- 1. work orders ----------
export const WO_CATEGORIES = ["plumbing", "electrical", "hvac", "furniture", "appliance", "safety", "cleaning", "other"] as const;
export const WO_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export const WO_STATUSES = ["open", "in_progress", "on_hold", "resolved", "cancelled"] as const;
export type WoCategory = (typeof WO_CATEGORIES)[number];
export type WoPriority = (typeof WO_PRIORITIES)[number];
export type WoStatus = (typeof WO_STATUSES)[number];

export const WO_LABEL: Record<string, string> = {
  open: "Open", in_progress: "In progress", on_hold: "On hold", resolved: "Resolved", cancelled: "Cancelled",
  low: "Low", normal: "Normal", high: "High", urgent: "Urgent",
  plumbing: "Plumbing", electrical: "Electrical", hvac: "HVAC", furniture: "Furniture", appliance: "Appliance", safety: "Safety", cleaning: "Cleaning", other: "Other",
};

/** Transition table of the database trigger (open is never a target; resolved/cancelled are terminal). */
const WO_NEXT: Record<WoStatus, WoStatus[]> = {
  open: ["in_progress", "on_hold", "cancelled"],
  in_progress: ["on_hold", "resolved"],
  on_hold: ["in_progress", "cancelled"],
  resolved: [],
  cancelled: [],
};
export const nextWorkOrderStatuses = (from: string): WoStatus[] => WO_NEXT[from as WoStatus] ?? [];
export const isClosedWorkOrder = (status: string): boolean => status === "resolved" || status === "cancelled";

export interface WorkOrderRow {
  id: string;
  room_id: string | null;
  room_number: string | null;
  title: string;
  description: string | null;
  category: WoCategory;
  priority: WoPriority;
  status: WoStatus;
  reported_by: string;
  assigned_to: string | null;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

/** Who may change the status (UI only): owner/manager any order; front desk and housekeeping their own (reported or assigned). */
export function canChangeWorkOrderStatus(role: MemberRole | null | undefined, userId: string | null | undefined, wo: Pick<WorkOrderRow, "reported_by" | "assigned_to" | "status">): boolean {
  if (isClosedWorkOrder(wo.status)) return false;
  if (canManageOperations(role)) return true;
  if (role === "front_desk" || role === "housekeeping") return Boolean(userId) && (wo.reported_by === userId || wo.assigned_to === userId);
  return false;
}

interface WoQueryRow extends Omit<WorkOrderRow, "room_number"> {
  rooms: Rel<{ number: string }>;
}
export async function listWorkOrders(propertyId: string): Promise<WorkOrderRow[]> {
  const rows = check(
    await supabase
      .from("maintenance_work_orders")
      .select("id, room_id, title, description, category, priority, status, reported_by, assigned_to, resolution_note, created_at, resolved_at, rooms(number)")
      .eq("property_id", propertyId)
      .order("created_at", { ascending: false })
      .limit(300),
  ) as unknown as WoQueryRow[];
  return rows.map(({ rooms, ...w }) => ({ ...w, room_number: one(rooms)?.number ?? null }));
}

export async function createWorkOrder(i: {
  propertyId: string; roomId: string | null; title: string; description: string; category: WoCategory; priority: WoPriority; takeRoomOutOfOrder: boolean;
}): Promise<string> {
  return check(
    await supabase.rpc("create_work_order", {
      p_property_id: i.propertyId,
      p_room_id: i.roomId,
      p_title: i.title.trim(),
      p_description: i.description.trim() || null,
      p_category: i.category,
      p_priority: i.priority,
      p_take_room_out_of_order: i.takeRoomOutOfOrder,
    }),
  ) as string;
}
export async function assignWorkOrder(id: string, assignee: string | null): Promise<void> {
  check(await supabase.rpc("assign_work_order", { p_id: id, p_assignee: assignee }));
}
export interface WorkOrderStatusResult {
  id: string;
  status: string;
  previous_status: string;
  room_id: string | null;
  room_status: string | null;
  other_open_work_orders_for_room: number;
  hint: string | null;
}
export function parseStatusResult(d: unknown): WorkOrderStatusResult {
  if (!isObj(d) || typeof d.status !== "string") throw new Error("Unexpected work order response");
  return {
    id: str(d.id),
    status: d.status,
    previous_status: str(d.previous_status),
    room_id: typeof d.room_id === "string" ? d.room_id : null,
    room_status: typeof d.room_status === "string" ? d.room_status : null,
    other_open_work_orders_for_room: num(d.other_open_work_orders_for_room),
    hint: typeof d.hint === "string" && d.hint ? d.hint : null,
  };
}
export async function updateWorkOrderStatus(id: string, status: WoStatus, note: string): Promise<WorkOrderStatusResult> {
  return parseStatusResult(check(await supabase.rpc("update_work_order_status", { p_id: id, p_status: status, p_note: note.trim() || null })));
}

// ---------- 2. inventory ----------
export const INV_REASONS = ["receipt", "usage", "waste", "adjustment", "count"] as const;
export type InvReason = (typeof INV_REASONS)[number];
export const INV_REASON_LABEL: Record<InvReason, string> = {
  receipt: "Receipt (stock in)",
  usage: "Usage (stock out)",
  waste: "Waste (stock out)",
  adjustment: "Adjustment (in or out)",
  count: "Stock count correction (in or out)",
};
/** Reasons a role may record: housekeeping usage only (record_inventory_movement contract). */
export function allowedReasons(role: MemberRole | null | undefined): InvReason[] {
  if (canManageOperations(role)) return [...INV_REASONS];
  if (role === "housekeeping") return ["usage"];
  return [];
}
/** Sign rules of the inventory_movements CHECK: receipt +, usage/waste -, adjustment/count either way. */
export const reasonIsSigned = (r: InvReason): boolean => r === "adjustment" || r === "count";
export function signedDelta(reason: InvReason, quantity: number, direction: "in" | "out"): number {
  if (reason === "receipt") return quantity;
  if (reason === "usage" || reason === "waste") return -quantity;
  return direction === "in" ? quantity : -quantity;
}
export function parseQuantity(input: string): { ok: true; value: number } | { ok: false; error: string } {
  const t = input.trim();
  if (!/^\d{1,7}$/.test(t)) return { ok: false, error: "Enter a whole number from 1 to 1,000,000." };
  const v = Number(t);
  if (v < 1 || v > LIMITS.level) return { ok: false, error: "Enter a whole number from 1 to 1,000,000." };
  return { ok: true, value: v };
}
export function parseLevel(input: string): { ok: true; value: number } | { ok: false; error: string } {
  const t = input.trim();
  if (!/^\d{1,7}$/.test(t) || Number(t) > LIMITS.level) return { ok: false, error: "Enter a whole number from 0 to 1,000,000." };
  return { ok: true, value: Number(t) };
}
export const SKU_RE = /^[A-Z0-9._-]{1,40}$/;
export const normalizeSku = (s: string): string => s.trim().toUpperCase();

export interface InventoryRow {
  item_id: string;
  sku: string;
  name: string;
  unit: string;
  category: string;
  reorder_level: number;
  par_level: number;
  active: boolean;
  on_hand: number;
  below_reorder: boolean;
  to_par: number;
  last_movement_at: string | null;
}
export async function listInventory(propertyId: string): Promise<InventoryRow[]> {
  const rows = check(await supabase.rpc("list_inventory", { p_property_id: propertyId })) as Record<string, unknown>[] | null;
  return (rows ?? []).map((r) => ({
    item_id: str(r.item_id),
    sku: str(r.sku),
    name: str(r.name),
    unit: str(r.unit),
    category: str(r.category),
    reorder_level: num(r.reorder_level),
    par_level: num(r.par_level),
    active: r.active !== false,
    on_hand: num(r.on_hand),
    below_reorder: r.below_reorder === true,
    to_par: num(r.to_par),
    last_movement_at: typeof r.last_movement_at === "string" ? r.last_movement_at : null,
  }));
}
export async function createInventoryItem(i: { propertyId: string; sku: string; name: string; unit: string; category: string; reorder: number; par: number }): Promise<string> {
  return check(
    await supabase.rpc("create_inventory_item", {
      p_property_id: i.propertyId, p_sku: normalizeSku(i.sku), p_name: i.name.trim(), p_unit: i.unit.trim(), p_category: i.category.trim(), p_reorder_level: i.reorder, p_par_level: i.par,
    }),
  ) as string;
}
export async function updateInventoryItem(i: { itemId: string; name: string; unit: string; category: string; reorder: number; par: number; active: boolean }): Promise<void> {
  check(
    await supabase.rpc("update_inventory_item", {
      p_item_id: i.itemId, p_name: i.name.trim(), p_unit: i.unit.trim(), p_category: i.category.trim(), p_reorder_level: i.reorder, p_par_level: i.par, p_active: i.active,
    }),
  );
}
export interface MovementResult {
  movement_id: string;
  item_id: string;
  on_hand: number;
  below_reorder: boolean;
  replayed: boolean;
}
export function parseMovementResult(d: unknown): MovementResult {
  if (!isObj(d)) throw new Error("Unexpected inventory response");
  return { movement_id: str(d.movement_id), item_id: str(d.item_id), on_hand: num(d.on_hand), below_reorder: d.below_reorder === true, replayed: d.replayed === true };
}
export async function recordInventoryMovement(i: { itemId: string; delta: number; reason: InvReason; note: string; unitCostMinor: number | null; key: string }): Promise<MovementResult> {
  return parseMovementResult(
    check(
      await supabase.rpc("record_inventory_movement", {
        p_item_id: i.itemId, p_delta: i.delta, p_reason: i.reason, p_note: i.note.trim() || null, p_unit_cost_minor: i.unitCostMinor, p_idempotency_key: i.key,
      }),
    ),
  );
}

// ---------- 3. staff shifts ----------
export const DEPARTMENTS = ["front_desk", "housekeeping", "maintenance", "management", "food_beverage", "other"] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const DEPARTMENT_LABEL: Record<Department, string> = {
  front_desk: "Front desk", housekeeping: "Housekeeping", maintenance: "Maintenance", management: "Management", food_beverage: "Food and beverage", other: "Other",
};
export interface ShiftRow {
  shift_id: string;
  user_id: string;
  department: Department;
  shift_date: string;
  starts_at: string;
  ends_at: string;
  overnight: boolean;
  status: "scheduled" | "cancelled";
  note: string | null;
}
const hm = (t: unknown): string => str(t).slice(0, 5);
export async function listShifts(propertyId: string, from: string, to: string): Promise<ShiftRow[]> {
  const rows = check(await supabase.rpc("list_shifts", { p_property_id: propertyId, p_from: from, p_to: to })) as Record<string, unknown>[] | null;
  return (rows ?? []).map((r) => ({
    shift_id: str(r.shift_id),
    user_id: str(r.user_id),
    department: str(r.department) as Department,
    shift_date: str(r.shift_date),
    starts_at: hm(r.starts_at),
    ends_at: hm(r.ends_at),
    overnight: r.overnight === true,
    status: r.status === "cancelled" ? "cancelled" : "scheduled",
    note: typeof r.note === "string" && r.note ? r.note : null,
  }));
}
export async function createShift(i: { propertyId: string; userId: string; department: Department; date: string; start: string; end: string; note: string }): Promise<string> {
  return check(
    await supabase.rpc("create_shift", {
      p_property_id: i.propertyId, p_user_id: i.userId, p_department: i.department, p_shift_date: i.date, p_starts_at: i.start, p_ends_at: i.end, p_note: i.note.trim() || null,
    }),
  ) as string;
}
export async function cancelShift(shiftId: string): Promise<void> {
  check(await supabase.rpc("cancel_shift", { p_shift_id: shiftId }));
}
/** Minutes between two HH:MM times; an end at or before the start means the next day (database rule). */
export function shiftMinutes(start: string, end: string): number {
  const m = (t: string) => {
    const [h, mi] = t.split(":").map(Number);
    return (h ?? 0) * 60 + (mi ?? 0);
  };
  const s = m(start);
  const e = m(end);
  return e > s ? e - s : e + 1440 - s;
}
export function validateShiftTimes(start: string, end: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return "Enter a start and an end time.";
  if (start === end) return "A shift cannot start and end at the same time.";
  if (shiftMinutes(start, end) > 16 * 60) return "A shift cannot be longer than 16 hours.";
  return null;
}

export interface StaffingSummary {
  date: string;
  departments: Record<Department, { staff: number; shifts: number; scheduled_minutes: number }>;
  total_staff: number;
  housekeeping: {
    scheduled_staff: number; open_clean_tasks: number; in_progress_clean_tasks: number; dirty_rooms: number;
    departures_expected: number; departures_remaining: number; stayovers: number; tasks_per_scheduled_housekeeper: number | null;
  };
}
export function parseStaffingSummary(d: unknown): StaffingSummary {
  if (!isObj(d) || !isObj(d.departments) || !isObj(d.housekeeping)) throw new Error("Unexpected staffing response");
  const deps = {} as StaffingSummary["departments"];
  for (const k of DEPARTMENTS) {
    const v = isObj(d.departments[k]) ? (d.departments[k] as Record<string, unknown>) : {};
    deps[k] = { staff: num(v.staff), shifts: num(v.shifts), scheduled_minutes: num(v.scheduled_minutes) };
  }
  const h = d.housekeeping;
  return {
    date: str(d.date),
    departments: deps,
    total_staff: num(d.total_staff),
    housekeeping: {
      scheduled_staff: num(h.scheduled_staff),
      open_clean_tasks: num(h.open_clean_tasks),
      in_progress_clean_tasks: num(h.in_progress_clean_tasks),
      dirty_rooms: num(h.dirty_rooms),
      departures_expected: num(h.departures_expected),
      departures_remaining: num(h.departures_remaining),
      stayovers: num(h.stayovers),
      tasks_per_scheduled_housekeeper: h.tasks_per_scheduled_housekeeper == null ? null : num(h.tasks_per_scheduled_housekeeper),
    },
  };
}
export async function getStaffingSummary(propertyId: string, date: string | null): Promise<StaffingSummary> {
  return parseStaffingSummary(check(await supabase.rpc("get_staffing_summary", { p_property_id: propertyId, p_date: date })));
}

// ---------- 4. forecast + analytics ----------
export interface ForecastRow {
  stay_date: string;
  sellable_rooms: number;
  otb_room_nights: number;
  otb_occupancy_pct: number;
  arrivals: number;
  departures: number;
  pickup_avg_additional: number;
  history_samples: number;
  no_history: boolean;
  pickup_estimate_room_nights: number;
  pickup_estimate_occupancy_pct: number;
  otb_revenue_minor: number;
  projected_revenue_minor: number;
}
export async function getOccupancyForecast(propertyId: string, from: string, days: number): Promise<ForecastRow[]> {
  const rows = check(await supabase.rpc("get_occupancy_forecast", { p_property_id: propertyId, p_from: from, p_days: days })) as Record<string, unknown>[] | null;
  return (rows ?? []).map((r) => ({
    stay_date: str(r.stay_date),
    sellable_rooms: num(r.sellable_rooms),
    otb_room_nights: num(r.otb_room_nights),
    otb_occupancy_pct: num(r.otb_occupancy_pct),
    arrivals: num(r.arrivals),
    departures: num(r.departures),
    pickup_avg_additional: num(r.pickup_avg_additional),
    history_samples: num(r.history_samples),
    no_history: r.no_history === true,
    pickup_estimate_room_nights: num(r.pickup_estimate_room_nights),
    pickup_estimate_occupancy_pct: num(r.pickup_estimate_occupancy_pct),
    otb_revenue_minor: num(r.otb_revenue_minor),
    projected_revenue_minor: num(r.projected_revenue_minor),
  }));
}

export interface Kpis {
  room_nights_sold: number; sellable_rooms: number; occupancy_pct: number; room_revenue_minor: number; adr_minor: number; revpar_minor: number;
}
export interface AnalyticsReport {
  currency: string;
  from: string;
  to: string;
  days: number;
  sellable_rooms: number;
  totals: Kpis & {
    available_room_nights: number; bookings: number; cancellations: number; cancellation_rate_pct: number; no_shows: number; average_length_of_stay: number;
  };
  by_day: Array<Kpis & { date: string }>;
  by_room_type: Array<Kpis & { room_type_id: string; code: string; name: string }>;
  by_source: Array<{ source: string; bookings: number; cancellations: number; room_nights_sold: number; room_revenue_minor: number; adr_minor: number; revenue_share_pct: number }>;
}
const kpis = (r: Record<string, unknown>): Kpis => ({
  room_nights_sold: num(r.room_nights_sold), sellable_rooms: num(r.sellable_rooms), occupancy_pct: num(r.occupancy_pct),
  room_revenue_minor: num(r.room_revenue_minor), adr_minor: num(r.adr_minor), revpar_minor: num(r.revpar_minor),
});
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
export function parseAnalyticsReport(d: unknown): AnalyticsReport {
  if (!isObj(d) || !isObj(d.totals)) throw new Error("Unexpected analytics response");
  const t = d.totals;
  return {
    currency: isObj(d.property) ? str(d.property.currency) || "USD" : "USD",
    from: str(d.from),
    to: str(d.to),
    days: num(d.days),
    sellable_rooms: num(d.sellable_rooms),
    totals: {
      ...kpis(t),
      sellable_rooms: num(d.sellable_rooms),
      available_room_nights: num(t.available_room_nights),
      bookings: num(t.bookings),
      cancellations: num(t.cancellations),
      cancellation_rate_pct: num(t.cancellation_rate_pct),
      no_shows: num(t.no_shows),
      average_length_of_stay: num(t.average_length_of_stay),
    },
    by_day: arr(d.by_day).map((r) => ({ ...kpis(r), date: str(r.date) })),
    by_room_type: arr(d.by_room_type).map((r) => ({ ...kpis(r), room_type_id: str(r.room_type_id), code: str(r.code), name: str(r.name) })),
    by_source: arr(d.by_source).map((r) => ({
      source: str(r.source), bookings: num(r.bookings), cancellations: num(r.cancellations), room_nights_sold: num(r.room_nights_sold),
      room_revenue_minor: num(r.room_revenue_minor), adr_minor: num(r.adr_minor), revenue_share_pct: num(r.revenue_share_pct),
    })),
  };
}
export async function getAnalyticsReport(propertyId: string, from: string, to: string): Promise<AnalyticsReport> {
  return parseAnalyticsReport(check(await supabase.rpc("get_analytics_report", { p_property_id: propertyId, p_from: from, p_to: to })));
}

/** Add days to a YYYY-MM-DD string without timezone shifting. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetweenInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}
/** Range check mirroring the RPCs: from <= to and at most 366 days inclusive. */
export function validateRange(from: string, to: string): string | null {
  if (!from || !to) return "Choose a start and an end date.";
  if (from > to) return "The start date must not be after the end date.";
  if (daysBetweenInclusive(from, to) > 366) return "Choose a range of at most 366 days.";
  return null;
}
export const SOURCE_LABEL: Record<string, string> = {
  direct: "Direct", phone: "Phone", walk_in: "Walk-in", booking_site: "Booking site", corporate: "Corporate", other: "Other",
};
