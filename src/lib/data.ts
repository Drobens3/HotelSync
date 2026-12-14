import { supabase } from "./supabase";
import { ROOM_STATUSES, type Dashboard, type Membership, type Profile, type Property, type RoomRow, type RoomStatus } from "./types";

/** Typed data access. All reads go through the user's session, so RLS applies. */

function fail(error: { message: string } | null): never {
  throw new Error(error?.message ?? "Request failed");
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, platform_role")
    .eq("id", userId)
    .maybeSingle();
  if (error) fail(error);
  return (data as Profile | null) ?? null;
}

interface MembershipRow {
  organization_id: string;
  role: Membership["role"];
  organizations: { id: string; name: string } | { id: string; name: string }[] | null;
}

export function mapMemberships(rows: MembershipRow[]): Membership[] {
  return rows.map((r) => {
    const org = Array.isArray(r.organizations) ? r.organizations[0] : r.organizations;
    return { organization_id: r.organization_id, role: r.role, organization_name: org?.name ?? "Organization" };
  });
}

export async function fetchMemberships(userId: string): Promise<Membership[]> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("organization_id, role, organizations(id, name)")
    .eq("user_id", userId);
  if (error) fail(error);
  return mapMemberships((data ?? []) as unknown as MembershipRow[]);
}

export async function fetchProperties(): Promise<Property[]> {
  const { data, error } = await supabase
    .from("properties")
    .select("id, organization_id, name, timezone, currency, address, city, country, total_rooms")
    .order("name");
  if (error) fail(error);
  return (data ?? []) as Property[];
}

export async function updateDisplayName(userId: string, displayName: string): Promise<void> {
  const { error } = await supabase.from("profiles").update({ display_name: displayName.trim() }).eq("id", userId);
  if (error) fail(error);
}

export async function createOrganization(input: {
  orgName: string;
  propertyName: string;
  timezone: string;
  currency: string;
  withDemoData: boolean;
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_organization", {
    p_org_name: input.orgName.trim(),
    p_property_name: input.propertyName.trim(),
    p_timezone: input.timezone,
    p_currency: input.currency,
    p_with_demo_data: input.withDemoData,
  });
  if (error) throw error; // keep the message: the max-3 rule is mapped by friendlyError
  return data as string;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Validate the get_dashboard JSON (ARCHITECTURE.md section 5) before rendering it. */
export function parseDashboard(raw: unknown): Dashboard {
  if (!isObj(raw)) throw new Error("Unexpected dashboard response");
  const { property, rooms, occupancy, arrivals, departures, revenue } = raw as Record<string, unknown>;
  if (
    !isObj(property) || !isObj(rooms) || !isObj(occupancy) || !isObj(arrivals) || !isObj(departures) || !isObj(revenue) ||
    typeof raw.business_date !== "string" || !isNum(raw.in_house) ||
    typeof property.currency !== "string" || typeof property.name !== "string" || typeof property.timezone !== "string" ||
    !isNum(rooms.total) || !isObj(rooms.by_status) ||
    !isNum(occupancy.occupied) || !isNum(occupancy.sellable) || !isNum(occupancy.percent) ||
    !isNum(arrivals.expected) || !isNum(arrivals.checked_in) ||
    !isNum(departures.expected) || !isNum(departures.checked_out) ||
    !isNum(revenue.room_revenue_today_minor) || !isNum(revenue.adr_minor) || !isNum(revenue.revpar_minor)
  ) {
    throw new Error("Unexpected dashboard response");
  }
  const by = rooms.by_status;
  const by_status = {} as Record<RoomStatus, number>;
  for (const s of ROOM_STATUSES) by_status[s] = isNum(by[s]) ? by[s] : 0;
  return {
    property: { id: String(property.id ?? ""), name: property.name, timezone: property.timezone, currency: property.currency },
    business_date: raw.business_date,
    rooms: { total: rooms.total, by_status },
    occupancy: { occupied: occupancy.occupied, sellable: occupancy.sellable, percent: occupancy.percent },
    arrivals: { expected: arrivals.expected, checked_in: arrivals.checked_in },
    departures: { expected: departures.expected, checked_out: departures.checked_out },
    in_house: raw.in_house,
    revenue: {
      room_revenue_today_minor: revenue.room_revenue_today_minor,
      adr_minor: revenue.adr_minor,
      revpar_minor: revenue.revpar_minor,
    },
  };
}

export async function fetchDashboard(propertyId: string, businessDate: string): Promise<Dashboard> {
  const { data, error } = await supabase.rpc("get_dashboard", {
    p_property_id: propertyId,
    p_business_date: businessDate,
  });
  if (error) throw error;
  return parseDashboard(data);
}

interface RoomQueryRow {
  id: string;
  number: string;
  floor: number | null;
  status: RoomStatus;
  room_types: { code: string; name: string } | { code: string; name: string }[] | null;
}

export function mapRooms(rows: RoomQueryRow[]): RoomRow[] {
  return rows.map((r) => {
    const t = Array.isArray(r.room_types) ? r.room_types[0] : r.room_types;
    return { id: r.id, number: r.number, floor: r.floor, status: r.status, type_code: t?.code ?? null, type_name: t?.name ?? null };
  });
}

export async function fetchRooms(propertyId: string): Promise<RoomRow[]> {
  const { data, error } = await supabase
    .from("rooms")
    .select("id, number, floor, status, room_types(code, name)")
    .eq("property_id", propertyId)
    .order("floor", { ascending: true })
    .order("number", { ascending: true })
    .limit(1000);
  if (error) fail(error);
  return mapRooms((data ?? []) as unknown as RoomQueryRow[]);
}
