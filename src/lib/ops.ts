import { supabase } from "./supabase";
import type {
  AvailabilityRow, FolioData, GuestRow, HistoryRow, ReservationRow, ReservationStatus, RoomRow, RoomStatus, TaskRow,
} from "./types";

/**
 * Phase 4 data access. Reads use the signed-in user's session (RLS applies); every write is an RPC
 * from the contract in docs/DATABASE.md. Errors keep their message so friendlyOpError can map them.
 */

type Rel<T> = T | T[] | null;
const one = <T,>(v: Rel<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/** Keep only characters that are safe inside a PostgREST filter value. */
export function sanitizeSearch(q: string): string {
  return q.replace(/[^\p{L}\p{N} @._+-]/gu, "").trim().slice(0, 60);
}

// ---------- reservations (read) ----------
const RES_SELECT =
  "id, confirmation_code, guest_id, room_type_id, room_id, check_in, check_out, status, adults, children, total_minor, currency, source, created_at, guests(first_name, last_name, email, phone), room_types(code, name), rooms(number)";

interface ResQueryRow extends Omit<ReservationRow, "guest" | "type_code" | "type_name" | "room_number"> {
  guests: Rel<ReservationRow["guest"]>;
  room_types: Rel<{ code: string; name: string }>;
  rooms: Rel<{ number: string }>;
}

export function mapReservation(r: ResQueryRow): ReservationRow {
  const { guests, room_types, rooms, ...rest } = r;
  return { ...rest, guest: one(guests), type_code: one(room_types)?.code ?? null, type_name: one(room_types)?.name ?? null, room_number: one(rooms)?.number ?? null };
}

export interface ReservationQuery {
  status?: ReservationStatus | "all";
  /** arrival date range (inclusive) */
  from?: string;
  to?: string;
  checkInOn?: string;
  checkOutOn?: string;
  statuses?: ReservationStatus[];
  q?: string;
  limit?: number;
}

async function guestIdsMatching(propertyId: string, q: string): Promise<string[]> {
  let query = supabase.from("guests").select("id").eq("property_id", propertyId);
  for (const token of q.split(/\s+/).filter(Boolean)) {
    query = query.or(`first_name.ilike.%${token}%,last_name.ilike.%${token}%`);
  }
  return check(await query.limit(200)).map((g) => (g as { id: string }).id);
}

export async function listReservations(propertyId: string, o: ReservationQuery = {}): Promise<ReservationRow[]> {
  let query = supabase.from("reservations").select(RES_SELECT).eq("property_id", propertyId);
  if (o.status && o.status !== "all") query = query.eq("status", o.status);
  if (o.statuses) query = query.in("status", o.statuses);
  if (o.from) query = query.gte("check_in", o.from);
  if (o.to) query = query.lte("check_in", o.to);
  if (o.checkInOn) query = query.eq("check_in", o.checkInOn);
  if (o.checkOutOn) query = query.eq("check_out", o.checkOutOn);
  const q = sanitizeSearch(o.q ?? "");
  if (q) {
    const ids = await guestIdsMatching(propertyId, q);
    const parts = [`confirmation_code.ilike.%${q}%`];
    if (ids.length) parts.push(`guest_id.in.(${ids.join(",")})`);
    query = query.or(parts.join(","));
  }
  const rows = check(await query.order("check_in", { ascending: true }).order("created_at", { ascending: true }).limit(o.limit ?? 200));
  return (rows as unknown as ResQueryRow[]).map(mapReservation);
}

export async function getReservation(id: string): Promise<ReservationRow | null> {
  const row = check(await supabase.from("reservations").select(RES_SELECT).eq("id", id).maybeSingle());
  return row ? mapReservation(row as unknown as ResQueryRow) : null;
}

export async function getHistory(reservationId: string): Promise<HistoryRow[]> {
  return check(
    await supabase.from("reservation_history").select("id, action, from_status, to_status, details, created_at").eq("reservation_id", reservationId).order("created_at", { ascending: true }),
  ) as HistoryRow[];
}

/** Open/closed folio balances for many reservations (folio_summary view; PII roles only). */
export async function fetchBalances(reservationIds: string[]): Promise<Record<string, number>> {
  if (reservationIds.length === 0) return {};
  const rows = check(await supabase.from("folio_summary").select("reservation_id, balance_minor").in("reservation_id", reservationIds)) as {
    reservation_id: string;
    balance_minor: number;
  }[];
  return Object.fromEntries(rows.map((r) => [r.reservation_id, Number(r.balance_minor)]));
}

// ---------- availability + create ----------
export async function searchAvailability(propertyId: string, checkIn: string, checkOut: string): Promise<AvailabilityRow[]> {
  const rows = check(await supabase.rpc("search_availability", { p_property_id: propertyId, p_check_in: checkIn, p_check_out: checkOut }));
  return ((rows ?? []) as AvailabilityRow[]).map((r) => ({
    ...r,
    available: Number(r.available),
    nightly_rate_minor: Number(r.nightly_rate_minor),
    total_minor: Number(r.total_minor),
  }));
}

export interface NewGuest {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
}

export async function createReservation(i: {
  propertyId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  guest?: NewGuest;
  guestId?: string;
  source?: string;
}): Promise<string> {
  const guest = i.guest
    ? { first_name: i.guest.first_name.trim(), last_name: i.guest.last_name.trim(), ...(i.guest.email?.trim() ? { email: i.guest.email.trim() } : {}), ...(i.guest.phone?.trim() ? { phone: i.guest.phone.trim() } : {}) }
    : null;
  const res = await supabase.rpc("create_reservation", {
    p_property_id: i.propertyId,
    p_room_type_id: i.roomTypeId,
    p_check_in: i.checkIn,
    p_check_out: i.checkOut,
    p_adults: i.adults,
    p_children: i.children,
    p_guest: guest,
    p_guest_id: i.guestId ?? null,
    p_source: i.source ?? "direct",
  });
  return check(res) as string;
}

// ---------- reservation workflow RPCs ----------
export async function assignRoom(reservationId: string, roomId: string): Promise<void> {
  check(await supabase.rpc("assign_room", { p_reservation_id: reservationId, p_room_id: roomId }));
}
export async function checkInReservation(reservationId: string, roomId?: string): Promise<string> {
  return check(await supabase.rpc("check_in", { p_reservation_id: reservationId, p_room_id: roomId ?? null })) as string;
}
export async function checkOutReservation(reservationId: string): Promise<{ balance_minor: number; housekeeping_task_id: string | null }> {
  const d = check(await supabase.rpc("check_out", { p_reservation_id: reservationId }));
  return isObj(d)
    ? { balance_minor: Number(d.balance_minor ?? 0), housekeeping_task_id: typeof d.housekeeping_task_id === "string" ? d.housekeeping_task_id : null }
    : { balance_minor: 0, housekeeping_task_id: null };
}
export async function cancelReservation(reservationId: string, reason: string): Promise<void> {
  check(await supabase.rpc("cancel_reservation", { p_reservation_id: reservationId, p_reason: reason.trim() }));
}
export async function markNoShow(reservationId: string): Promise<void> {
  check(await supabase.rpc("mark_no_show", { p_reservation_id: reservationId }));
}

/** Rooms of a type that could take this stay: not out of service, no overlapping active stay (room_stays has no PII). */
export async function fetchAssignableRooms(
  propertyId: string,
  r: { room_type_id: string; check_in: string; check_out: string; id: string },
  readyOnly: boolean,
): Promise<RoomRow[]> {
  let q = supabase.from("rooms").select("id, number, floor, status").eq("property_id", propertyId).eq("room_type_id", r.room_type_id).neq("status", "out_of_service").neq("status", "occupied").order("number");
  if (readyOnly) q = q.in("status", ["available", "clean", "inspected"]);
  const rooms = check(await q.limit(500)) as { id: string; number: string; floor: number | null; status: RoomStatus }[];
  if (rooms.length === 0) return [];
  const stays = check(
    await supabase
      .from("room_stays")
      .select("room_id")
      .eq("property_id", propertyId)
      .in("room_id", rooms.map((x) => x.id))
      .in("status", ["pending", "confirmed", "checked_in"])
      .lt("check_in", r.check_out)
      .gt("check_out", r.check_in)
      .neq("id", r.id),
  ) as { room_id: string }[];
  const busy = new Set(stays.map((s) => s.room_id));
  return rooms.filter((x) => !busy.has(x.id)).map((x) => ({ ...x, type_code: null, type_name: null }));
}

// ---------- folio ----------
export async function getFolio(reservationId: string): Promise<FolioData | null> {
  const res = await supabase.rpc("get_folio", { p_reservation_id: reservationId });
  if (res.error) {
    if (/folio not found/i.test(res.error.message)) return null;
    throw res.error;
  }
  const d = res.data as unknown;
  if (!isObj(d) || !isObj(d.folio) || !Array.isArray(d.entries)) throw new Error("Unexpected folio response");
  const num = (v: unknown) => Number(v ?? 0);
  return {
    folio: d.folio as unknown as FolioData["folio"],
    balance_minor: num(d.balance_minor),
    charges_minor: num(d.charges_minor),
    payments_minor: num(d.payments_minor),
    refunds_minor: num(d.refunds_minor),
    adjustments_minor: num(d.adjustments_minor),
    entries: (d.entries as FolioData["entries"]).map((e) => ({ ...e, amount_minor: num(e.amount_minor) })),
  };
}
export async function postCharge(i: { folioId: string; amountMinor: number; description: string; category: string; key: string }): Promise<string> {
  return check(
    await supabase.rpc("post_charge", { p_folio_id: i.folioId, p_amount_minor: i.amountMinor, p_description: i.description.trim(), p_category: i.category, p_idempotency_key: i.key }),
  ) as string;
}
export async function recordPayment(i: { folioId: string; amountMinor: number; method: string; reference: string; key: string }): Promise<string> {
  return check(
    await supabase.rpc("record_payment", {
      p_folio_id: i.folioId, p_amount_minor: i.amountMinor, p_method: i.method, p_reference: i.reference.trim() || null, p_idempotency_key: i.key,
    }),
  ) as string;
}

// ---------- guests ----------
const GUEST_SELECT = "id, first_name, last_name, email, phone, vip, notes, created_at";
export async function listGuests(propertyId: string, q: string, limit = 100): Promise<GuestRow[]> {
  let query = supabase.from("guests").select(GUEST_SELECT).eq("property_id", propertyId);
  const s = sanitizeSearch(q);
  for (const token of s.split(/\s+/).filter(Boolean)) {
    query = query.or(`first_name.ilike.%${token}%,last_name.ilike.%${token}%,email.ilike.%${token}%`);
  }
  return check(await query.order("last_name").order("first_name").limit(limit)) as GuestRow[];
}
export async function getGuest(id: string): Promise<GuestRow | null> {
  return (check(await supabase.from("guests").select(GUEST_SELECT).eq("id", id).maybeSingle()) as GuestRow | null) ?? null;
}
export async function listGuestStays(guestId: string): Promise<ReservationRow[]> {
  const rows = check(await supabase.from("reservations").select(RES_SELECT).eq("guest_id", guestId).order("check_in", { ascending: false }).limit(100));
  return (rows as unknown as ResQueryRow[]).map(mapReservation);
}

// ---------- housekeeping ----------
interface TaskQueryRow extends Omit<TaskRow, "room_number" | "floor"> {
  rooms: Rel<{ number: string; floor: number | null }>;
}
export async function listTasks(propertyId: string, includeDone: boolean): Promise<TaskRow[]> {
  let q = supabase
    .from("housekeeping_tasks")
    .select("id, room_id, task_type, status, assigned_to, notes, created_at, started_at, completed_at, rooms(number, floor)")
    .eq("property_id", propertyId);
  q = includeDone ? q.order("created_at", { ascending: false }) : q.neq("status", "done").order("created_at", { ascending: true });
  const rows = check(await q.limit(300)) as unknown as TaskQueryRow[];
  return rows.map(({ rooms, ...t }) => ({ ...t, room_number: one(rooms)?.number ?? null, floor: one(rooms)?.floor ?? null }));
}
export async function startTask(id: string): Promise<void> {
  check(await supabase.rpc("start_housekeeping_task", { p_task_id: id }));
}
export async function completeTask(id: string): Promise<void> {
  check(await supabase.rpc("complete_housekeeping_task", { p_task_id: id }));
}
export async function updateRoomStatus(roomId: string, status: RoomStatus, reason?: string): Promise<string> {
  return check(await supabase.rpc("update_room_status", { p_room_id: roomId, p_status: status, p_reason: reason?.trim() || null })) as string;
}
