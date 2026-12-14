import { describe, expect, it } from "vitest";
import { safeHttpsUrl } from "./safeUrl";

describe("safeHttpsUrl", () => {
  it("keeps https URLs", () => {
    expect(safeHttpsUrl("https://github.com/o/r/commit/abc")).toBe("https://github.com/o/r/commit/abc");
  });
  it("rejects other schemes, relative and empty values", () => {
    for (const v of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "http://example.com", "/relative", "", null, undefined]) {
      expect(safeHttpsUrl(v)).toBeUndefined();
    }
  });
});
