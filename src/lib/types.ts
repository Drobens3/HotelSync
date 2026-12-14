// Shared types. Money is always integer minor units + ISO currency code (CLAUDE.md conventions).

export type PlatformRole = "user" | "super_admin";
export type MemberRole = "owner" | "manager" | "front_desk" | "housekeeping" | "accountant" | "viewer";

export const ROOM_STATUSES = [
  "available",
  "occupied",
  "dirty",
  "clean",
  "inspected",
  "out_of_order",
  "out_of_service",
] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

export interface Profile {
  id: string;
  display_name: string | null;
  platform_role: PlatformRole;
}

export interface Membership {
  organization_id: string;
  organization_name: string;
  role: MemberRole;
}

export interface Property {
  id: string;
  organization_id: string;
  name: string;
  timezone: string;
  currency: string;
  address: string | null;
  city: string | null;
  country: string | null;
  total_rooms: number | null;
}

export interface RoomRow {
  id: string;
  number: string;
  floor: number | null;
  status: RoomStatus;
  type_code: string | null;
  type_name: string | null;
}

/** Shape of public.get_dashboard (docs/ARCHITECTURE.md section 5). */
export interface Dashboard {
  property: { id: string; name: string; timezone: string; currency: string };
  business_date: string;
  rooms: { total: number; by_status: Record<RoomStatus, number> };
  occupancy: { occupied: number; sellable: number; percent: number };
  arrivals: { expected: number; checked_in: number };
  departures: { expected: number; checked_out: number };
  in_house: number;
  revenue: { room_revenue_today_minor: number; adr_minor: number; revpar_minor: number };
}

// ---- Phase 4 operations ----

export const RESERVATION_STATUSES = ["pending", "confirmed", "checked_in", "checked_out", "cancelled", "no_show"] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export interface GuestRef {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
}

export interface ReservationRow {
  id: string;
  confirmation_code: string;
  guest_id: string;
  room_type_id: string;
  room_id: string | null;
  check_in: string;
  check_out: string;
  status: ReservationStatus;
  adults: number;
  children: number;
  total_minor: number;
  currency: string;
  source: string;
  created_at: string;
  guest: GuestRef | null;
  type_code: string | null;
  type_name: string | null;
  room_number: string | null;
}

export interface HistoryRow {
  id: string;
  action: string;
  from_status: string | null;
  to_status: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AvailabilityRow {
  room_type_id: string;
  code: string;
  name: string;
  available: number;
  nightly_rate_minor: number;
  total_minor: number;
}

export interface FolioEntry {
  id: string;
  entry_type: "charge" | "payment" | "adjustment" | "refund";
  category: string | null;
  amount_minor: number;
  description: string | null;
  method: string | null;
  reference: string | null;
  reason: string | null;
  posted_by: string | null;
  created_at: string;
}

export interface FolioData {
  folio: { id: string; reservation_id: string; status: "open" | "closed"; currency: string };
  balance_minor: number;
  charges_minor: number;
  payments_minor: number;
  refunds_minor: number;
  adjustments_minor: number;
  entries: FolioEntry[];
}

export interface GuestRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  vip: boolean;
  notes: string | null;
  created_at: string;
}

export type TaskType = "clean" | "inspect" | "turndown";
export type TaskStatus = "open" | "in_progress" | "done";
export interface TaskRow {
  id: string;
  room_id: string;
  room_number: string | null;
  floor: number | null;
  task_type: TaskType;
  status: TaskStatus;
  assigned_to: string | null;
  notes: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}
