// ThirdEye service worker: installability + offline fallback + fast static assets.
// Deliberately small. It NEVER caches /api/* or HTML pages: those hold private, per-user data that must be
// fresh and must not outlive logout. The offline pages are the exception: they hold no data (the offline logistics
// page reads the copy the app keeps on the phone, removed at logout; the driver and reception pages read theirs with
// their link). Bump VERSION to drop old caches (and to re-download these pages after a deploy).
const VERSION = "v12";
const SHELL_CACHE = `thirdeye-shell-${VERSION}`;
const STATIC_CACHE = `thirdeye-static-${VERSION}`;
const OFFLINE_URL = "/offline";
const OFFLINE_LOGISTICS = "/offline/logistique";
// Pages opened from a link without an account (lot 2/4): one copy each, told the link's token with ?t=.
const LINK_PAGES = ["/livraison", "/reception"];

/** An offline page must work with no network at all: keep it, and the scripts and styles it names. */
async function precachePage(shell, path) {
  await shell.add(path);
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
        // Never blocks the install: without them, these pages fall back to the plain offline page.
        await Promise.all([OFFLINE_LOGISTICS, ...LINK_PAGES.map((p) => `${p}/offline`)].map((p) => precachePage(cache, p).catch(() => {})));
      })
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

  // Pages: network first; when offline show the cached offline page. Page HTML is never stored. A logistics page
  // goes to the offline logistics page instead, which is told which page it replaces (?from=).
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const logistics = await caches.match(OFFLINE_LOGISTICS);
        if (logistics && url.pathname === OFFLINE_LOGISTICS) return logistics;
        if (logistics && url.pathname.startsWith("/app/logistique")) {
          return Response.redirect(`${self.location.origin}${OFFLINE_LOGISTICS}?from=${encodeURIComponent(url.pathname)}`, 302);
        }
        const link = LINK_PAGES.find((p) => url.pathname.startsWith(`${p}/`));
        const copy = link && (await caches.match(`${link}/offline`));
        if (copy && url.pathname === `${link}/offline`) return copy;
        if (copy) return Response.redirect(`${self.location.origin}${link}/offline?t=${encodeURIComponent(url.pathname.slice(link.length + 1))}`, 302);
        return caches.match(OFFLINE_URL);
      }),
    );
    return;
  }

  // Hashed build assets, icons and vendored files (scanner, map worker) never change for a given URL: cache first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/vendor/")) {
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
