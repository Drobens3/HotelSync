/* HotelSync service worker (plain JS, served from /sw.js with Cache-Control: no-cache).
 *
 * Scope of caching: the static app shell only (documents we ship, hashed /assets/*, icons,
 * manifest, offline page). The Cache API ignores HTTP caching headers, so every exclusion is
 * enforced here in code:
 *   - never non-GET requests
 *   - never cross-origin requests (Supabase, Open-Meteo, ...): we do not even call respondWith
 *   - never /api/* or /.netlify/functions/*
 *   - never a request that carries an Authorization header
 * Bump VERSION when this file's caching rules or the precache list change; the browser only
 * installs a new worker when the bytes of this file change.
 */
const VERSION = "v1";
const PREFIX = "hotelsync-";
const SHELL_CACHE = `${PREFIX}shell-${VERSION}`;
const ASSET_CACHE = `${PREFIX}assets-${VERSION}`;
const PRECACHE = [
  "/",
  "/index.html",
  "/offline.html",
  "/offline.css",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  // No automatic skipWaiting: the page offers "Reload" and sends SKIP_WAITING.
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX) && !keep.has(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (type === "CLEAR_CACHES") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => caches.delete(k)))),
    );
  }
});

/** True only for requests this worker is allowed to handle at all. */
function isCacheable(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith("/api/") || url.pathname === "/api") return false;
  if (url.pathname.startsWith("/.netlify/")) return false;
  if (request.headers.has("authorization")) return false;
  return true;
}

async function navigate(request) {
  try {
    const response = await fetch(request);
    const type = response.headers.get("content-type") || "";
    if (response.ok && !response.redirected && type.includes("text/html")) {
      // Every SPA route returns the same public index.html: keep the offline copy fresh.
      const cache = await caches.open(SHELL_CACHE);
      await cache.put("/index.html", response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match("/index.html")) || (await cache.match("/offline.html")) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isCacheable(request, url)) return; // browser handles it normally (network only)

  if (request.mode === "navigate") {
    event.respondWith(navigate(request));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request));
  } else if (PRECACHE.includes(url.pathname)) {
    event.respondWith(caches.open(SHELL_CACHE).then((c) => c.match(url.pathname)).then((hit) => hit || fetch(request)));
  }
  // anything else: not handled, goes straight to the network
});
