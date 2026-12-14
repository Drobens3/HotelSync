// @vitest-environment node
// Argument-aware approvers (catalog.ts) and card detection (validate.ts), Vera Phase 10 review L1 and L3.
// Pure functions: no mocks. The SQL twins are proven by supabase/tests/43_phase10_review_fixes.sql.
import { describe, expect, it } from "vitest";
import { approverRolesFor, canApprove, canReject, getTool, needsApprovalFacts } from "./catalog.ts";
import { looksLikeCardNumber, luhnValid, validateToolInput } from "./validate.ts";

const t = (n: string) => getTool(n)!;
const ME = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";
const ID = "12121212-1212-4212-8212-121212121212";

describe("approverRolesFor / canApprove (Vera L1)", () => {
  it("room status: housekeeping only approves clean and inspected", () => {
    const room = t("update_room_status");
    expect(approverRolesFor(room, { room_id: ID, status: "out_of_order", reason: "Cracked window" })).toEqual(["owner", "manager", "front_desk"]);
    expect(approverRolesFor(room, { room_id: ID, status: "out_of_service", reason: "Renovation" })).toEqual(["owner", "manager", "front_desk"]);
    expect(approverRolesFor(room, { room_id: ID, status: "available" })).toEqual(["owner", "manager", "front_desk"]);
    expect(approverRolesFor(room, { room_id: ID, status: "clean" })).toEqual(["owner", "manager", "front_desk", "housekeeping"]);
    expect(approverRolesFor(room, { room_id: ID, status: "inspected" })).toContain("housekeeping");
    expect(canApprove(room, "housekeeping", { room_id: ID, status: "out_of_order", reason: "x y z" }, { userId: ME, roomStatus: "dirty" })).toBe(false);
    expect(canApprove(room, "front_desk", { room_id: ID, status: "out_of_order", reason: "x y z" })).toBe(true);
    expect(canApprove(room, "manager", { room_id: ID, status: "out_of_order", reason: "x y z" })).toBe(true);
    expect(canApprove(room, "owner", { room_id: ID, status: "out_of_service", reason: "x y z" })).toBe(true);
  });

  it("room status: housekeeping also needs the room row (dirty to clean, clean to inspected)", () => {
    const room = t("update_room_status");
    const clean = { room_id: ID, status: "clean" };
    expect(canApprove(room, "housekeeping", clean)).toBe(false); // no facts: not offered
    expect(canApprove(room, "housekeeping", clean, { userId: ME, roomStatus: "dirty" })).toBe(true);
    expect(canApprove(room, "housekeeping", clean, { userId: ME, roomStatus: "available" })).toBe(false);
    expect(canApprove(room, "housekeeping", clean, { userId: ME, roomStatus: null })).toBe(false);
    expect(canApprove(room, "housekeeping", { room_id: ID, status: "inspected" }, { userId: ME, roomStatus: "clean" })).toBe(true);
    expect(canApprove(room, "housekeeping", { room_id: ID, status: "inspected" }, { userId: ME, roomStatus: "dirty" })).toBe(false);
    expect(canApprove(room, "front_desk", clean)).toBe(true); // no row rule for front_desk
  });

  it("stock movement: housekeeping only approves usage; owner and manager approve every reason", () => {
    const mv = t("record_inventory_movement");
    for (const reason of ["receipt", "waste", "count", "adjustment"]) {
      const args = { item_id: ID, delta: reason === "receipt" ? 5 : -1, reason };
      expect(canApprove(mv, "housekeeping", args)).toBe(false);
      expect(canApprove(mv, "owner", args)).toBe(true);
      expect(canApprove(mv, "manager", args)).toBe(true);
      expect(canApprove(mv, "front_desk", args)).toBe(false);
    }
    expect(canApprove(mv, "housekeeping", { item_id: ID, delta: -1, reason: "usage" })).toBe(true);
    expect(approverRolesFor(mv, { item_id: ID, delta: -1 })).toEqual(["owner", "manager"]); // no reason: housekeeping is not an approver
  });

  it("work order status: front_desk and housekeeping only for orders they reported or hold", () => {
    const wo = t("update_work_order_status");
    const args = { work_order_id: ID, status: "in_progress" };
    expect(needsApprovalFacts(wo, "front_desk")).toBe(true);
    expect(needsApprovalFacts(wo, "manager")).toBe(false);
    for (const role of ["front_desk", "housekeeping"]) {
      expect(canApprove(wo, role, args)).toBe(false); // no facts
      expect(canApprove(wo, role, args, { userId: ME, workOrder: null })).toBe(false);
      expect(canApprove(wo, role, args, { userId: ME, workOrder: { assigned_to: OTHER, reported_by: OTHER } })).toBe(false);
      expect(canApprove(wo, role, args, { userId: ME, workOrder: { assigned_to: null, reported_by: ME } })).toBe(true);
      expect(canApprove(wo, role, args, { userId: ME, workOrder: { assigned_to: ME, reported_by: OTHER } })).toBe(true);
    }
    for (const role of ["owner", "manager"]) expect(canApprove(wo, role, args)).toBe(true);
    for (const role of ["accountant", "viewer"]) expect(canApprove(wo, role, args, { userId: ME, workOrder: { assigned_to: ME, reported_by: ME } })).toBe(false);
  });

  it("without args the per-tool map is used (tool list); other tools are unchanged; read tools never approve", () => {
    expect(canApprove(t("update_room_status"), "housekeeping")).toBe(true);
    expect(canApprove(t("record_inventory_movement"), "housekeeping")).toBe(true);
    expect(canApprove(t("record_payment"), "front_desk", { folio_id: ID, amount_minor: 100, method: "cash" })).toBe(false);
    expect(canApprove(t("record_payment"), "accountant", { folio_id: ID, amount_minor: 100, method: "cash" })).toBe(true);
    expect(canApprove(t("assign_work_order"), "front_desk", { work_order_id: ID, assignee_id: ID })).toBe(false);
    expect(canApprove(t("list_inventory"), "owner")).toBe(false);
    expect(canApprove(t("list_inventory"), "owner", {})).toBe(false);
  });

  it("the effective approvers are always a subset of the per-tool map", () => {
    for (const name of ["update_room_status", "record_inventory_movement", "update_work_order_status", "post_charge"]) {
      for (const args of [{}, { status: "clean" }, { status: "out_of_order" }, { reason: "usage" }, { reason: "receipt" }]) {
        for (const r of approverRolesFor(t(name), args)) expect(t(name).approver_roles).toContain(r);
      }
    }
  });
});

describe("looksLikeCardNumber (Vera L3)", () => {
  it("refuses numbers with any separator and the card security code patterns", () => {
    for (const v of [
      "4111111111111111", "4111 1111 1111 1111", "4111  1111  1111  1111", "4111.1111.1111.1111", "4111/1111/1111/1111", "4111-1111-1111-1111",
      "4111_1111_1111_1111", "4111, 1111, 1111, 1111", "pays with 4111 - 1111 / 1111 . 1111 today", "3782 822463 10005", "3056 930902 5904",
      "6304 0000 0000 0000 000", "41111111111111111111", "cvv 123", "CVC: 1234", "cvv2=987", "the security code is 987", "card verification value 4821",
    ]) expect(looksLikeCardNumber(v), v).toBe(true);
  });
  it("accepts phone numbers, dates, times, timestamps, uuids and ordinary text", () => {
    for (const v of [
      "+1 555 123 4567", "+44 20 7946 0958", "(555) 123-4567 ext 12", "+86 138 0013 8000", "+49 1512 3456789", "2026-12-14", "08:00-16:00",
      "2026-12-14T08:00:00.123Z", "2026-12-14 08:00:00+00:00", "f47ac10b-58cc-4372-a567-0e02b2c3d479", "00000000-0000-0000-0000-000000000900",
      "confirmation HS-20261214-0042", "Room 101 towels 200 sheets 300 pillows 40", "Total 1,250.00 USD, deposit 500.00", "security guard on duty from 22:00", "",
    ]) expect(looksLikeCardNumber(v), v).toBe(false);
  });
  it("luhn", () => {
    expect(luhnValid("4111111111111111")).toBe(true);
    expect(luhnValid("4111111111111112")).toBe(false);
    expect(luhnValid("")).toBe(false);
  });
  it("write tool inputs are refused for any variant, in any free-text field", () => {
    expect(validateToolInput(t("create_work_order"), { title: "Pay 4111.1111.1111.1111", category: "other", priority: "low" }).ok).toBe(false);
    expect(validateToolInput(t("create_work_order"), { title: "Broken lock", description: "guest cvv 123", category: "other", priority: "low" }).ok).toBe(false);
    expect(validateToolInput(t("update_work_order_status"), { work_order_id: ID, status: "resolved", note: "4111/1111/1111/1111" }).ok).toBe(false);
    expect(validateToolInput(t("create_work_order"), { title: "Call +1 555 123 4567 on 2026-12-14 08:00", category: "other", priority: "low" }).ok).toBe(true);
  });
});

describe("re-review fixes (Vera F1 to F3)", () => {
  it("F1: format uuid values are canonicalised to lower case", () => {
    const upper = "ABCDEF12-1212-4212-8212-ABCDEF121212";
    const v = validateToolInput(t("record_inventory_movement"), { item_id: upper, delta: -1, reason: "usage" });
    expect(v.ok && v.value.item_id).toBe(upper.toLowerCase());
    const w = validateToolInput(t("post_charge"), { folio_id: upper, category: "spa", amount_minor: 100, description: "Spa" });
    expect(w.ok && w.value.folio_id).toBe(upper.toLowerCase());
    // already canonical values and non-uuid strings are untouched
    const same = validateToolInput(t("post_charge"), { folio_id: ID, category: "spa", amount_minor: 100, description: "Spa ABC" });
    expect(same.ok && same.value.folio_id).toBe(ID);
    expect(same.ok && same.value.description).toBe("Spa ABC");
    // validating a canonical value again gives the same value (execution re-validates the stored arguments)
    if (w.ok) expect(validateToolInput(t("post_charge"), w.value)).toEqual(w);
    expect(validateToolInput(t("post_charge"), { folio_id: "not-a-uuid", category: "spa", amount_minor: 100, description: "Spa" }).ok).toBe(false);
  });
  it("F2: digits separated by newline, tab or carriage return are card numbers", () => {
    for (const v of ["4111\n1111\n1111\n1111", "E4111\n1111\n1111\n1111", "4111\t1111\t1111\t1111", "4111\r\n1111\r\n1111\r\n1111", "x\n\n4111 \n1111\n 1111\n1111"]) {
      expect(looksLikeCardNumber(v), JSON.stringify(v)).toBe(true);
      expect(validateToolInput(t("create_work_order"), { title: v, category: "other", priority: "low" }).ok, JSON.stringify(v)).toBe(false);
    }
    expect(validateToolInput(t("create_work_order"), { title: "Line one\nCall +1 555 123 4567\n\troom 101", category: "other", priority: "low" }).ok).toBe(true);
  });
  it("F3: canReject = creator, owner or manager, or whoever could approve", () => {
    expect(canReject("housekeeping", ME, ME, false)).toBe(true);
    expect(canReject("housekeeping", ME, OTHER, false)).toBe(false);
    expect(canReject("front_desk", ME, OTHER, false)).toBe(false);
    expect(canReject("front_desk", ME, OTHER, true)).toBe(true);
    expect(canReject("owner", ME, OTHER, false)).toBe(true);
    expect(canReject("manager", ME, OTHER, false)).toBe(true);
    expect(canReject("viewer", ME, undefined, false)).toBe(false);
    // wired to canApprove: housekeeping cannot reject a manager's receipt or an out_of_order proposal, front_desk not a foreign work order
    const receipt = { item_id: ID, delta: 5, reason: "receipt" };
    expect(canReject("housekeeping", ME, OTHER, canApprove(t("record_inventory_movement"), "housekeeping", receipt))).toBe(false);
    expect(canReject("housekeeping", ME, OTHER, canApprove(t("update_room_status"), "housekeeping", { room_id: ID, status: "out_of_order", reason: "Window" }, { userId: ME, roomStatus: "dirty" }))).toBe(false);
    const wo = { work_order_id: ID, status: "in_progress" };
    expect(canReject("front_desk", ME, OTHER, canApprove(t("update_work_order_status"), "front_desk", wo, { userId: ME, workOrder: { assigned_to: OTHER, reported_by: OTHER } }))).toBe(false);
    expect(canReject("front_desk", ME, OTHER, canApprove(t("update_work_order_status"), "front_desk", wo, { userId: ME, workOrder: { assigned_to: null, reported_by: ME } }))).toBe(true);
  });
});
