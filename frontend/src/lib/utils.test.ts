import { formatMoney, formatPercent, initials, titleCase } from "./utils";

describe("formatting", () => {
  it("formats minor units without float drift", () => {
    expect(formatMoney(1999, "USD")).toBe("$19.99");
    expect(formatMoney(-5000, "EUR")).toBe("-€50.00");
    expect(formatMoney(null)).toBe("—");
  });
  it("formats percentages", () => {
    expect(formatPercent(0.8649)).toBe("86.5%");
  });
  it("builds initials and titles", () => {
    expect(initials("Olivia Bennett")).toBe("OB");
    expect(titleCase("checked_in")).toBe("Checked In");
  });
});
