/** Service worker registration, update flow and cache clearing. Production only (see main.tsx). */

type Listener = () => void;
const listeners = new Set<Listener>();
let waiting: ServiceWorker | null = null;
let reloading = false;
let updateRequested = false;

function announce(worker: ServiceWorker) {
  waiting = worker;
  listeners.forEach((l) => l());
}

/** Subscribe to "a new version is ready". Returns an unsubscribe function. Fires immediately if one is already waiting. */
export function onUpdateAvailable(listener: Listener): () => void {
  listeners.add(listener);
  if (waiting) listener();
  return () => {
    listeners.delete(listener);
  };
}

/** Activate the waiting worker; the page reloads once when it takes control. */
export function applyUpdate(): void {
  updateRequested = true;
  waiting?.postMessage({ type: "SKIP_WAITING" });
}

/** Delete every HotelSync cache (call on sign-out). Safe when Cache Storage is unavailable. */
export async function clearPwaCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith("hotelsync-")).map((k) => caches.delete(k)));
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  const container = navigator.serviceWorker;

  container.addEventListener("controllerchange", () => {
    // First install also fires controllerchange (clients.claim); only reload after the user asked for an update.
    if (!updateRequested || reloading) return;
    reloading = true;
    window.location.reload();
  });

  try {
    const reg = await container.register("/sw.js", { scope: "/", updateViaCache: "none" });
    // A waiting worker only counts as an update when an older version is controlling the page.
    if (reg.waiting && container.controller) announce(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const installing = reg.installing;
      installing?.addEventListener("statechange", () => {
        if (installing.state === "installed" && container.controller) announce(installing);
      });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void reg.update().catch(() => undefined);
    });
    return reg;
  } catch {
    return null; // The app works without a service worker.
  }
}

/** Test helper: reset module state. */
export function __resetForTests(): void {
  listeners.clear();
  waiting = null;
  reloading = false;
  updateRequested = false;
}
