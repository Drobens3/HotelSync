import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { FolioData, ReservationRow } from "../lib/types";

// MOCKED: supabase client and the operations data layer (no network). Real e2e coverage is in e2e/operations.spec.ts.
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
const ops = vi.hoisted(() => ({
  checkOutReservation: vi.fn(), checkInReservation: vi.fn(), fetchBalances: vi.fn(), fetchAssignableRooms: vi.fn(),
  assignRoom: vi.fn(), cancelReservation: vi.fn(), markNoShow: vi.fn(),
}));
vi.mock("../lib/ops", async (orig) => ({ ...(await orig<typeof import("../lib/ops")>()), ...Object.fromEntries(Object.entries(ops).map(([k, f]) => [k, (...a: unknown[]) => f(...a)])) }));

import { FolioTable, withRunningBalance } from "./Folio";
import { ReservationActions, availableActions } from "./ReservationActions";
import { navItems } from "./AppShell";

const res: ReservationRow = {
  id: "r1", confirmation_code: "HS-AAAA1111", guest_id: "g1", room_type_id: "t1", room_id: "rm1", check_in: "2026-12-14", check_out: "2026-12-16",
  status: "confirmed", adults: 2, children: 0, total_minor: 25800, currency: "USD", source: "direct", created_at: "2026-12-01T00:00:00Z",
  guest: { first_name: "Ada", last_name: "Lovelace", email: null, phone: null }, type_code: "STQ", type_name: "Standard Queen", room_number: "101",
};
const folio: FolioData = {
  folio: { id: "f1", reservation_id: "r1", status: "open", currency: "USD" },
  balance_minor: 10000, charges_minor: 25800, payments_minor: 15800, refunds_minor: 0, adjustments_minor: 0,
  entries: [
    { id: "e1", entry_type: "charge", category: "room", amount_minor: 12900, description: "Room charge 2026-12-14", method: null, reference: null, reason: null, posted_by: null, created_at: "2026-12-14T10:00:00Z" },
    { id: "e2", entry_type: "charge", category: "room", amount_minor: 12900, description: "Room charge 2026-12-15", method: null, reference: null, reason: null, posted_by: null, created_at: "2026-12-14T10:00:00Z" },
    { id: "e3", entry_type: "payment", category: null, amount_minor: -15800, description: null, method: "cash", reference: null, reason: null, posted_by: null, created_at: "2026-12-14T11:00:00Z" },
  ],
};

describe("Folio rendering (money from minor units)", () => {
  it("shows server balance and a running balance column", () => {
    expect(withRunningBalance(folio.entries).map((e) => e.running)).toEqual([12900, 25800, 10000]);
    render(<FolioTable data={folio} />);
    expect(screen.getByTestId("folio-balance-value")).toHaveTextContent("$100.00");
    const rows = screen.getAllByTestId("folio-row");
    expect(rows).toHaveLength(3);
    expect(rows[2]).toHaveTextContent("-$158.00");
    expect(rows[2]).toHaveTextContent("$100.00");
  });
});

describe("role-based navigation", () => {
  const labels = (...a: Parameters<typeof navItems>) => navItems(...a).map((i) => i.label);
  it("front desk sees guest screens; housekeeping and viewer do not", () => {
    expect(labels(false, "front_desk", false)).toEqual(["Dashboard", "Front Desk", "Reservations", "Guests", "Housekeeping", "Rooms", "Maintenance", "Inventory", "Shifts", "Reports", "Settings"]);
    for (const r of ["housekeeping", "viewer"] as const) {
      const l = labels(false, r, false);
      expect(l).not.toContain("Guests");
      expect(l).not.toContain("Front Desk");
      expect(l).not.toContain("Reservations");
      expect(l).toContain("Housekeeping");
    }
    expect(labels(false, "accountant", false)).toContain("Guests");
  });
  it("Admin and Dev Agents only for super admin; Hotel Agents only when built", () => {
    expect(labels(false, "owner", true)).not.toContain("Dev Agents");
    expect(labels(false, "owner", true)).toContain("Hotel Agents");
    expect(labels(true, "owner", false)).toEqual(expect.arrayContaining(["Admin", "Dev Agents"]));
    expect(labels(false, "owner", false)).not.toContain("Admin");
  });
});

describe("front desk actions", () => {
  beforeEach(() => Object.values(ops).forEach((f) => f.mockReset()));
  const renderActions = (r: ReservationRow, role: Parameters<typeof ReservationActions>[0]["role"], extra: { balanceMinor?: number } = {}) => {
    const onDone = vi.fn();
    render(
      <MemoryRouter>
        <ReservationActions reservation={r} role={role} propertyId="p1" businessDate="2026-12-14" onDone={onDone} {...extra} />
      </MemoryRouter>,
    );
    return onDone;
  };

  it("offers actions per status and role (pure)", () => {
    expect(availableActions(res, "front_desk", "2026-12-14")).toMatchObject({ assign: true, checkIn: true, cancel: true, checkOut: false });
    expect(availableActions({ ...res, status: "checked_in" }, "manager", "2026-12-14")).toMatchObject({ checkOut: true, checkIn: false, cancel: false });
    expect(availableActions({ ...res, check_in: "2026-12-20" }, "owner", "2026-12-14").checkIn).toBe(false);
    expect(Object.values(availableActions(res, "accountant", "2026-12-14")).some(Boolean)).toBe(false);
  });

  it("hides every action for a read-only role", () => {
    renderActions(res, "accountant");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("checks in an assigned reservation", async () => {
    ops.checkInReservation.mockResolvedValue("folio-1");
    const onDone = renderActions(res, "front_desk");
    await userEvent.click(screen.getByRole("button", { name: /Check in/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(ops.checkInReservation).toHaveBeenCalledWith("r1");
  });

  it("blocks check-out with a clear message when the balance is not zero (no RPC call)", async () => {
    renderActions({ ...res, status: "checked_in" }, "front_desk", { balanceMinor: 4550 });
    await userEvent.click(screen.getByRole("button", { name: /Check out/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("$45.50");
    expect(screen.getByRole("status")).toHaveTextContent(/must be zero/);
    expect(ops.checkOutReservation).not.toHaveBeenCalled();
  });

  it("checks out when the balance is zero", async () => {
    ops.checkOutReservation.mockResolvedValue({ balance_minor: 0, housekeeping_task_id: "t" });
    const onDone = renderActions({ ...res, status: "checked_in" }, "front_desk", { balanceMinor: 0 });
    await userEvent.click(screen.getByRole("button", { name: /Check out/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(ops.checkOutReservation).toHaveBeenCalledWith("r1");
  });

  it("shows a friendly message for a fixed server error", async () => {
    ops.checkInReservation.mockRejectedValue({ message: "room is not clean" });
    renderActions(res, "owner");
    await userEvent.click(screen.getByRole("button", { name: /Check in/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not clean/);
  });
});
