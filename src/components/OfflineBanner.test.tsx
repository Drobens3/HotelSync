import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "./OfflineBanner";
import { UpdateToast } from "./UpdateToast";
import { __resetForTests } from "../pwa/register";

function setOnline(v: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(v);
}

describe("OfflineBanner", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is hidden online", () => {
    setOnline(true);
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the offline message when starting offline", () => {
    setOnline(false);
    render(<OfflineBanner />);
    expect(screen.getByRole("status")).toHaveTextContent("You're offline — showing cached pages; changes can't be saved");
  });

  it("reacts to offline and online events", () => {
    setOnline(true);
    render(<OfflineBanner />);
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("UpdateToast", () => {
  it("renders nothing without an update", () => {
    __resetForTests();
    render(<UpdateToast />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
