import { describe, expect, it } from "vitest";
import { containsCardNumber, currencyDigits, minorToInputString, parseAmountToMinor } from "./money";
import { friendlyOpError } from "./opErrors";
import { allowedRoomTransitions } from "./roles";

describe("parseAmountToMinor (string arithmetic, no floats)", () => {
  it.each([
    ["25", 2500], ["25.5", 2550], ["25.50", 2550], ["0.99", 99], ["0,10", 10], ["19.99", 1999], ["1.15", 115], ["0.07", 7], [" 1 000.01 ", 100001],
  ])("%s -> %d", (input, minor) => {
    expect(parseAmountToMinor(input)).toEqual({ ok: true, minor });
  });
  it("avoids the classic float error (19.99*100 = 1998.9999999999998)", () => {
    expect((parseAmountToMinor("19.99") as { minor: number }).minor).toBe(1999);
  });
  it.each(["", "abc", "-5", "1e3", "1.234", "0", "0.00", "1,000.00", "1000000.01", "12.", ".5", "NaN"])("rejects %j", (input) => {
    expect(parseAmountToMinor(input).ok).toBe(false);
  });
  it("respects zero-decimal currencies", () => {
    expect(currencyDigits("JPY")).toBe(0);
    expect(parseAmountToMinor("500", 0)).toEqual({ ok: true, minor: 500 });
    expect(parseAmountToMinor("5.5", 0).ok).toBe(false);
  });
  it("round-trips minor units to an input string", () => {
    expect(minorToInputString(1999)).toBe("19.99");
    expect(minorToInputString(5)).toBe("0.05");
    expect(minorToInputString(500, 0)).toBe("500");
  });
});

describe("containsCardNumber", () => {
  it("rejects 13+ digit runs, also with spaces or dashes", () => {
    expect(containsCardNumber("4111111111111111")).toBe(true);
    expect(containsCardNumber("4111 1111 1111 1111")).toBe(true);
    expect(containsCardNumber("4111-1111-1111-1111")).toBe(true);
    expect(containsCardNumber("ref 1234567890123")).toBe(true);
  });
  it("allows normal references", () => {
    expect(containsCardNumber("TERM-8841 auth 123456")).toBe(false);
    expect(containsCardNumber("")).toBe(false);
  });
});

describe("friendlyOpError", () => {
  it("maps fixed RPC strings and never reflects unknown text", () => {
    expect(friendlyOpError({ message: "folio balance must be zero before check-out" })).toMatch(/must be zero/);
    expect(friendlyOpError({ message: "room is not clean" })).toMatch(/not clean/);
    expect(friendlyOpError({ message: "insufficient privileges" })).toMatch(/role/);
    expect(friendlyOpError({ message: "secret internal stack trace" }, "fallback")).toBe("fallback");
  });
});

describe("allowedRoomTransitions (update_room_status contract)", () => {
  it("housekeeping: dirty->clean and clean->inspected only", () => {
    expect(allowedRoomTransitions("housekeeping", "dirty")).toEqual(["clean"]);
    expect(allowedRoomTransitions("housekeeping", "clean")).toEqual(["inspected"]);
    expect(allowedRoomTransitions("housekeeping", "inspected")).toEqual([]);
    expect(allowedRoomTransitions("housekeeping", "available")).toEqual([]);
  });
  it("front desk/manager may set out_of_order; nobody changes occupied; viewer/accountant nothing", () => {
    expect(allowedRoomTransitions("front_desk", "clean")).toContain("out_of_order");
    expect(allowedRoomTransitions("manager", "occupied")).toEqual([]);
    expect(allowedRoomTransitions("viewer", "dirty")).toEqual([]);
    expect(allowedRoomTransitions("accountant", "dirty")).toEqual([]);
  });
});
