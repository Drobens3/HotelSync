import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LandingFeatures, { parseFeatures } from "./LandingFeatures";

describe("LandingFeatures (console-editable data, not code)", () => {
  it("renders the shipped feature list", () => {
    render(<LandingFeatures />);
    expect(screen.getByRole("heading", { name: "Live dashboard" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("drops malformed, oversized or extra entries and never resolves prototype keys as icons", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ icon: "rooms", title: `T${i}`, text: "x" }));
    expect(parseFeatures({ features: many })).toHaveLength(8);
    expect(parseFeatures({ features: [{ title: "a".repeat(61), text: "x" }] })).toEqual([]);
    expect(parseFeatures({ features: [{ title: 1, text: "x" }, null, "s"] })).toEqual([]);
    expect(parseFeatures(null)).toEqual([]);
    expect(parseFeatures({ features: "<script>" })).toEqual([]);
    const [f] = parseFeatures({ features: [{ icon: "constructor", title: "A", text: "B" }] });
    expect(f.icon).not.toBe(Object);
  });

  it("renders text as text, not HTML", () => {
    const [f] = parseFeatures({ features: [{ title: "<img src=x onerror=alert(1)>", text: "ok" }] });
    expect(f.title).toBe("<img src=x onerror=alert(1)>");
  });
});
