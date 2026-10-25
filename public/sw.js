// ThirdEye service worker: installability + offline fallback + fast static assets.
// Deliberately small. It NEVER caches /api/* or HTML pages: those hold private, per-user data that must be
// fresh and must not outlive logout. The offline pages are the exception: they hold no data (the offline campaigns and
// logistics page reads the copy the app keeps on the phone, removed at logout). Bump VERSION to drop old caches
// (and to re-download the offline logistics page after a deploy).
const VERSION = "v11";
const SHELL_CACHE = `thirdeye-shell-${VERSION}`;
const STATIC_CACHE = `thirdeye-static-${VERSION}`;
const OFFLINE_URL = "/offline";
const OFFLINE_PLANS = "/offline/plans";
const OFFLINE_LOGISTICS = "/offline/logistique";
const OFFLINE_CAMPAIGNS = "/offline/campagnes";

/** The offline logistics page must work with no network at all: keep the scripts and styles it names too. */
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
        // Never blocks the install: without it, logistics offline falls back to the plain offline page.
        await cache.add(OFFLINE_PLANS).then(() => precacheLogistics(cache, OFFLINE_PLANS));
        await cache.add(OFFLINE_LOGISTICS).then(() => precacheLogistics(cache)).catch(() => {});
        await cache.add(OFFLINE_CAMPAIGNS).then(() => precacheLogistics(cache, OFFLINE_CAMPAIGNS)).catch(() => {});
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
        const plans = await caches.match(OFFLINE_PLANS);
        if (plans && url.pathname === OFFLINE_PLANS) return plans;
        if (plans && (url.pathname.startsWith("/app/espaces") || url.pathname.startsWith("/app/explorer"))) return Response.redirect(`${self.location.origin}${OFFLINE_PLANS}`, 302);
        const logistics = await caches.match(OFFLINE_LOGISTICS);
        if (logistics && url.pathname === OFFLINE_LOGISTICS) return logistics;
        if (logistics && url.pathname.startsWith("/app/logistique")) {
          return Response.redirect(`${self.location.origin}${OFFLINE_LOGISTICS}?from=${encodeURIComponent(url.pathname)}`, 302);
        }
        // A campaign page (list, campaign, contracts, payments) goes to the offline campaigns page.
        const campaigns = await caches.match(OFFLINE_CAMPAIGNS);
        if (campaigns && url.pathname === OFFLINE_CAMPAIGNS) return campaigns;
        if (campaigns && /^\/app\/(campagnes|contrats|paiements)(\/|$)/.test(url.pathname)) return Response.redirect(`${self.location.origin}${OFFLINE_CAMPAIGNS}`, 302);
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
