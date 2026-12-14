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
