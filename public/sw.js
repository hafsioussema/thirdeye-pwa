// ThirdEye service worker: installability + offline fallback + fast static assets.
// Deliberately small. It NEVER caches /api/* or HTML pages: those hold private, per-user data that must be
// fresh and must not outlive logout. Bump VERSION to drop old caches.
const VERSION = "v2";
const SHELL_CACHE = `thirdeye-shell-${VERSION}`;
const STATIC_CACHE = `thirdeye-static-${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL_CACHE, STATIC_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // always straight to the network

  // Pages: network first; when offline show the cached offline page. Page HTML is never stored.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Hashed build assets and icons never change for a given URL: cache first.
  // Dev chunks (Turbopack, /_next/static/chunks/[turbopack]_… or unhashed names) keep their URL across edits, so only
  // production build output is cached; everything else goes to the network.
  if (isImmutable(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
  }
});

/** Production build files carry a content hash in their name (`/_next/static/<buildId>/…`, `…/chunks/<hash>.js`, media). */
function isImmutable(path) {
  if (path.startsWith("/icons/")) return true;
  if (!path.startsWith("/_next/static/") || path.includes("turbopack") || path.includes("/development/")) return false;
  return /[-.][0-9a-f]{8,}\.[a-z0-9]+$/i.test(path) || /^\/_next\/static\/(media|[\w-]{20,})\//.test(path);
}
