// HotelSync service worker sketch: static shell + public pages only. Private data is never cached.
const VERSION = 'hs-shell-v1';
const PRECACHE = ['/', '/index.html', '/offline.html', '/manifest.webmanifest'];
const NEVER_CACHE = [/^\/api\//, /^\/\.netlify\/functions\//, /supabase\.co$/];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE))));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || NEVER_CACHE.some((rx) => rx.test(url.pathname) || rx.test(url.hostname))) return; // network only
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(event.request)) || caches.match('/offline.html')));
    return;
  }
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});
