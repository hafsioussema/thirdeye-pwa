// ThirdEye service worker: installability + offline mode + fast static assets.
// It NEVER caches /api/*. Page HTML is kept only for:
// - the offline pages, which hold no data (the offline plans and logistics pages read the copy the app keeps on the
//   phone, removed at logout);
// - the few read-only pages a field agent consults on the road (OFFLINE_PAGES), deleted at logout (message
//   "clear-user-data"), so private data never outlives the session on a shared phone.
// Bump VERSION to drop old caches (and to re-download the offline pages after a deploy).
const VERSION = "v11";
const SHELL_CACHE = `thirdeye-shell-${VERSION}`;
const STATIC_CACHE = `thirdeye-static-${VERSION}`;
const PAGES_CACHE = `thirdeye-pages-${VERSION}`;
const OFFLINE_URL = "/offline";
const OFFLINE_PLANS = "/offline/plans";
const OFFLINE_LOGISTICS = "/offline/logistique";

/** Agent pages readable offline: the last version seen online is shown, read-only, when the network is gone. */
const OFFLINE_PAGES = ["/app/missions/disponibles", "/app/mes-candidatures", "/app/profil"];

/** The offline plans and logistics pages must work with no network at all: keep the scripts and styles they name too. */
async function precacheLogistics(shell, path = OFFLINE_LOGISTICS) {
  const html = await (await shell.match(path)).text();
  const assets = new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) ?? []);
  await (await caches.open(STATIC_CACHE)).addAll([...assets]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then(async (cache) => {
        await cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]);
        // Never blocks the install: without them, plans and logistics fall back to the plain offline page.
        await cache.add(OFFLINE_PLANS).then(() => precacheLogistics(cache, OFFLINE_PLANS)).catch(() => {});
        await cache.add(OFFLINE_LOGISTICS).then(() => precacheLogistics(cache)).catch(() => {});
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL_CACHE, STATIC_CACHE, PAGES_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Logout: the saved agent pages hold that user's data.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "clear-user-data") event.waitUntil(caches.delete(PAGES_CACHE));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // always straight to the network

  // Pages: network first. A saved agent page (OFFLINE_PAGES) is refreshed on every visit and shown when offline.
  // Offline, a plans or logistics page goes to its offline page (logistics is told which page it replaces, ?from=);
  // any other page falls back to the offline screen.
  if (request.mode === "navigate") {
    const savable = OFFLINE_PAGES.includes(url.pathname);
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (savable && res.ok && !res.redirected && res.type === "basic") event.waitUntil(savePage(url.pathname, res.clone()));
          return res;
        })
        .catch(async () => {
          const saved = savable && (await caches.match(url.pathname, { cacheName: PAGES_CACHE }));
          if (saved) return saved;
          const plans = await caches.match(OFFLINE_PLANS);
          if (plans && url.pathname === OFFLINE_PLANS) return plans;
          if (plans && (url.pathname.startsWith("/app/espaces") || url.pathname.startsWith("/app/explorer"))) return Response.redirect(`${self.location.origin}${OFFLINE_PLANS}`, 302);
          const logistics = await caches.match(OFFLINE_LOGISTICS);
          if (logistics && url.pathname === OFFLINE_LOGISTICS) return logistics;
          if (logistics && url.pathname.startsWith("/app/logistique")) {
            return Response.redirect(`${self.location.origin}${OFFLINE_LOGISTICS}?from=${encodeURIComponent(url.pathname)}`, 302);
          }
          return caches.match(OFFLINE_URL);
        }),
    );
    return;
  }

  // Build assets, icons and vendored files (scanner, map worker) never change for a given URL: cache first.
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

/** Keeps the page and the build files it needs (scripts, styles, fonts), so it also renders offline the first time. */
async function savePage(path, res) {
  const html = await res.clone().text();
  const pages = await caches.open(PAGES_CACHE);
  await pages.put(path, res);
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])].filter(isImmutable);
  const statics = await caches.open(STATIC_CACHE);
  await Promise.all(assets.map(async (a) => (await statics.match(a)) || statics.add(a).catch(() => {})));
}

/**
 * Production build output (/_next/static/...) is content-addressed: a new build gets new URLs. The worker only runs
 * in production builds (register-sw.tsx removes it in dev), but dev chunks are skipped anyway: Turbopack keeps their
 * URL across edits.
 */
function isImmutable(path) {
  if (path.startsWith("/icons/") || path.startsWith("/vendor/")) return true;
  return path.startsWith("/_next/static/") && !path.includes("turbopack") && !path.includes("/development/");
}
