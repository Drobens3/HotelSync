import { describe, expect, it } from "vitest";
import { formatInt, formatMoney, formatPercent, roomStatusLabel } from "./format";
import { formatDateOnly, isValidDateString, isValidTimeZone, todayInTimeZone } from "./dates";

describe("formatMoney (minor units, display only)", () => {
  it("formats USD cents", () => {
    expect(formatMoney(1234500, "USD")).toBe("$12,345.00");
    expect(formatMoney(15431, "USD")).toBe("$154.31");
    expect(formatMoney(0, "USD")).toBe("$0.00");
    expect(formatMoney(5, "USD")).toBe("$0.05");
  });
  it("respects zero-decimal currencies", () => expect(formatMoney(1500, "JPY")).toBe("¥1,500"));
  it("does not throw for a bad currency", () => expect(formatMoney(100, "??")).toBe("100 ??"));
});

describe("other formatting", () => {
  it("percent and ints", () => {
    expect(formatPercent(55.2)).toBe("55.2%");
    expect(formatPercent(0)).toBe("0%");
    expect(formatInt(1500)).toBe("1,500");
  });
  it("room status labels", () => {
    expect(roomStatusLabel("out_of_order")).toBe("Out of order");
    expect(roomStatusLabel("weird_state")).toBe("weird state");
  });
});

describe("business date in the property's timezone", () => {
  // 2026-12-14T03:30Z is still 12-13 evening in New York (UTC-5) but already 12-14 in Tokyo and UTC.
  const instant = new Date("2026-12-14T03:30:00Z");
  it("differs by timezone", () => {
    expect(todayInTimeZone("America/New_York", instant)).toBe("2026-12-13");
    expect(todayInTimeZone("Asia/Tokyo", instant)).toBe("2026-12-14");
    expect(todayInTimeZone("UTC", instant)).toBe("2026-12-14");
  });
  it("handles DST boundaries", () => {
    expect(todayInTimeZone("America/New_York", new Date("2026-07-01T03:59:00Z"))).toBe("2026-06-30"); // UTC-4
    expect(todayInTimeZone("America/New_York", new Date("2026-07-01T04:00:00Z"))).toBe("2026-07-01");
  });
  it("falls back to UTC for an invalid zone", () => expect(todayInTimeZone("Not/AZone", instant)).toBe("2026-12-14"));
  it("validates", () => {
    expect(isValidTimeZone("Europe/Paris")).toBe(true);
    expect(isValidTimeZone("Nope/Nope")).toBe(false);
    expect(isValidDateString("2026-02-29")).toBe(false);
    expect(isValidDateString("2028-02-29")).toBe(true);
    expect(formatDateOnly("2026-12-14")).toBe("Mon, Dec 14, 2026");
  });
});
