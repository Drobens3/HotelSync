import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { describeArgs, redactedArgsJson, type ArgLookups } from "../lib/proposalArgs";

// MOCKED: data layer (no network). Reads are RLS-scoped in production.
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
const d = vi.hoisted(() => ({ fetchRooms: vi.fn(), listWorkOrders: vi.fn(), listInventory: vi.fn(), listMembers: vi.fn() }));
vi.mock("../lib/data", async (o) => ({ ...(await o<typeof import("../lib/data")>()), fetchRooms: (...a: unknown[]) => d.fetchRooms(...a) }));
vi.mock("../lib/opsExpansion", async (o) => ({
  ...(await o<typeof import("../lib/opsExpansion")>()),
  listWorkOrders: (...a: unknown[]) => d.listWorkOrders(...a),
  listInventory: (...a: unknown[]) => d.listInventory(...a),
  listMembers: (...a: unknown[]) => d.listMembers(...a),
}));
import { ProposalArgs } from "./ProposalArgs";

const IMG = "<img src=x onerror=alert(1)>";
const LINK = "[click](javascript:alert(1))";
const lk = (x: Partial<ArgLookups> = {}): ArgLookups => ({
  rooms: new Map([["r1", "103"]]), workOrders: new Map([["w1", IMG], ["w2", LINK]]), items: new Map([["i1", { sku: "TOWEL-B", name: "Bath towel" }]]),
  members: [{ user_id: "me-0001", role: "manager" }, { user_id: "hk-0002", display_name: "Liam Chen", role: "housekeeping" }], me: "me-0001", roleName: (r) => (r === "housekeeping" ? "Housekeeping" : "Manager"), ...x,
});

describe("describeArgs", () => {
  it("resolves ids and labels free text", () => {
    const rows = describeArgs({ work_order_id: "w1", assignee_id: "hk-0002", room_id: "r1", item_id: "i1", staff_user_id: "me-0001" }, lk(), "manager");
    expect(rows.map((r) => [r.key, r.value, r.kind])).toEqual([
      ["work_order_id", IMG, "free_text"], ["assignee_id", "Liam Chen · Housekeeping", "resolved"], ["room_id", "Room 103", "resolved"],
      ["item_id", "TOWEL-B · Bath towel", "resolved"], ["staff_user_id", "You", "resolved"],
    ]);
  });
  it("shows unknown ids raw and labelled unresolved", () => {
    const rows = describeArgs({ room_id: "zz", reservation_id: "res-9", assignee_id: "nobody" }, lk(), "manager");
    expect(rows.every((r) => r.kind === "unresolved" && r.value.includes("unresolved"))).toBe(true);
    expect(rows[0]?.value).toContain("zz");
  });
  it("hides unit cost from housekeeping, shows it to managers", () => {
    expect(describeArgs({ unit_cost_minor: 1234 }, lk(), "housekeeping")[0]).toMatchObject({ kind: "hidden", value: "Hidden for your role" });
    expect(describeArgs({ unit_cost_minor: 1234 }, lk(), "manager")[0]?.value).toBe("1234");
    expect(redactedArgsJson({ item_id: "i1", unit_cost_minor: 1234 }, "housekeeping")).not.toContain("1234");
    expect(redactedArgsJson({ item_id: "i1", unit_cost_minor: 1234 }, "manager")).toContain("1234");
  });
});

describe("ProposalArgs component", () => {
  beforeEach(() => {
    Object.values(d).forEach((f) => f.mockReset());
    d.fetchRooms.mockResolvedValue([{ id: "r1", number: "103" }]);
    d.listWorkOrders.mockResolvedValue([{ id: "w1", title: IMG }, { id: "w2", title: LINK }]);
    d.listInventory.mockResolvedValue([{ item_id: "i1", sku: "TOWEL-B", name: "Bath towel" }]);
    d.listMembers.mockResolvedValue([{ user_id: "hk-0002", display_name: "Liam Chen", role: "housekeeping" }]);
  });

  it("renders malicious work-order titles and free text inertly", async () => {
    const { container } = render(<ProposalArgs args={{ work_order_id: "w1", assignee_id: "hk-0002", room_id: "r1", note: LINK }} orgId="o" propertyId="p" role="manager" me="me-0001" />);
    const box = await screen.findByTestId("proposal-args");
    expect(await within(box).findByText(IMG, { exact: false })).toBeInTheDocument();
    expect(within(box).getAllByText(LINK, { exact: false }).length).toBeGreaterThan(0);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(within(box).getByText("Room 103")).toBeInTheDocument();
    expect(within(box).getByText(/^Liam Chen · /i)).toBeInTheDocument();
    expect(within(box).getAllByText(/entered by staff — not verified/).length).toBeGreaterThanOrEqual(2);
  });

  it("falls back to unresolved ids when the reads fail", async () => {
    d.fetchRooms.mockRejectedValue(new Error("denied"));
    d.listWorkOrders.mockRejectedValue(new Error("denied"));
    render(<ProposalArgs args={{ room_id: "r1", work_order_id: "w1" }} orgId="o" propertyId="p" role="housekeeping" me="me-0001" />);
    expect(await screen.findByText(/r1 \(unresolved id\)/)).toBeInTheDocument();
    expect(screen.getByText(/w1 \(unresolved id\)/)).toBeInTheDocument();
  });

  it("never shows a unit cost to housekeeping", async () => {
    render(<ProposalArgs args={{ item_id: "i1", delta: -2, unit_cost_minor: 987654 }} orgId="o" propertyId="p" role="housekeeping" me="me-0001" />);
    expect(await screen.findByText("TOWEL-B · Bath towel")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("987654");
    expect(screen.getByText("Hidden for your role")).toBeInTheDocument();
  });
});
