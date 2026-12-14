import type { Dashboard, Membership, Property } from "../lib/types";

/** Fixture shaped exactly like docs/ARCHITECTURE.md section 5 (get_dashboard). Fictional data. */
export const dashboardFixture: Dashboard = {
  property: { id: "p-1", name: "HotelSync Grand Hotel", timezone: "America/New_York", currency: "USD" },
  business_date: "2026-12-14",
  rooms: { total: 150, by_status: { available: 40, occupied: 80, dirty: 10, clean: 12, inspected: 3, out_of_order: 3, out_of_service: 2 } },
  occupancy: { occupied: 80, sellable: 145, percent: 55.2 },
  arrivals: { expected: 20, checked_in: 12 },
  departures: { expected: 18, checked_out: 9 },
  in_house: 80,
  revenue: { room_revenue_today_minor: 1234500, adr_minor: 15431, revpar_minor: 8513 },
};

export const property: Property = {
  id: "p-1",
  organization_id: "o-1",
  name: "HotelSync Grand Hotel",
  timezone: "America/New_York",
  currency: "USD",
  address: null,
  city: "Demo City",
  country: "US",
  total_rooms: 150,
};

export const membership: Membership = { organization_id: "o-1", organization_name: "Demo Org", role: "owner" };
