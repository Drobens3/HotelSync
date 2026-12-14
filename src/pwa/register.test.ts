import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetForTests, applyUpdate, clearPwaCaches, onUpdateAvailable, registerServiceWorker } from "./register";

type Handler = () => void;

function mockContainer(opts: { controller: boolean; waiting?: boolean }) {
  const containerHandlers: Record<string, Handler> = {};
  const regHandlers: Record<string, Handler> = {};
  const waitingWorker = { postMessage: vi.fn() };
  const installing = { state: "installing", postMessage: vi.fn(), addEventListener: vi.fn((_: string, h: Handler) => (installing as any).onstate = h) } as any;
  const reg = {
    waiting: opts.waiting ? waitingWorker : null,
    installing,
    addEventListener: (n: string, h: Handler) => (regHandlers[n] = h),
    update: vi.fn().mockResolvedValue(undefined),
  };
  const container = {
    controller: opts.controller ? {} : null,
    register: vi.fn().mockResolvedValue(reg),
    addEventListener: (n: string, h: Handler) => (containerHandlers[n] = h),
  };
  Object.defineProperty(navigator, "serviceWorker", { value: container, configurable: true });
  return { container, reg, regHandlers, containerHandlers, waitingWorker, installing };
}

describe("service worker registration", () => {
  beforeEach(() => __resetForTests());
  afterEach(() => {
    // @ts-expect-error cleanup of the mock
    delete navigator.serviceWorker;
    vi.restoreAllMocks();
  });

  it("registers /sw.js at scope / with updateViaCache none", async () => {
    const m = mockContainer({ controller: false });
    await registerServiceWorker();
    expect(m.container.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
  });

  it("does not announce an update on first install (no controller yet)", async () => {
    const m = mockContainer({ controller: false });
    const cb = vi.fn();
    onUpdateAvailable(cb);
    await registerServiceWorker();
    m.regHandlers.updatefound();
    m.installing.state = "installed";
    m.installing.onstate();
    expect(cb).not.toHaveBeenCalled();
  });

  it("announces an update when a new worker installs under an existing controller, and applyUpdate sends SKIP_WAITING", async () => {
    const m = mockContainer({ controller: true });
    const cb = vi.fn();
    onUpdateAvailable(cb);
    await registerServiceWorker();
    m.regHandlers.updatefound();
    m.installing.state = "installed";
    m.installing.onstate();
    expect(cb).toHaveBeenCalledTimes(1);
    applyUpdate();
    expect(m.installing.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });

  it("announces an already-waiting worker, including to late subscribers", async () => {
    mockContainer({ controller: true, waiting: true });
    await registerServiceWorker();
    const cb = vi.fn();
    onUpdateAvailable(cb);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("reloads on controllerchange only after the user applied an update", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const m = mockContainer({ controller: true, waiting: true });
    await registerServiceWorker();
    m.containerHandlers.controllerchange();
    expect(reload).not.toHaveBeenCalled(); // e.g. first-install clients.claim()
    applyUpdate();
    m.containerHandlers.controllerchange();
    m.containerHandlers.controllerchange();
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("returns null and does not throw when registration fails", async () => {
    const m = mockContainer({ controller: false });
    m.container.register.mockRejectedValue(new Error("nope"));
    await expect(registerServiceWorker()).resolves.toBeNull();
  });

  it("returns null when service workers are unsupported", async () => {
    await expect(registerServiceWorker()).resolves.toBeNull();
  });
});

describe("clearPwaCaches", () => {
  it("deletes only hotelsync-* caches", async () => {
    const del = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", { keys: vi.fn().mockResolvedValue(["hotelsync-shell-v1", "hotelsync-assets-v1", "other"]), delete: del });
    await clearPwaCaches();
    expect(del.mock.calls.map((c) => c[0]).sort()).toEqual(["hotelsync-assets-v1", "hotelsync-shell-v1"]);
    vi.unstubAllGlobals();
  });
});
