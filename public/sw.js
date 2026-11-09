// ThirdEye service worker: installability + offline mode + fast static assets.
// It NEVER caches /api/*. Page HTML is kept only for:
// - the offline pages, which hold no data (the offline logistics page reads the copy the app keeps on the phone,
//   removed at logout; the driver and reception pages read theirs with their link);
// - the few read-only pages a field agent consults on the road (OFFLINE_PAGES), deleted at logout (message
//   "clear-user-data"), so private data never outlives the session on a shared phone.
// Bump VERSION to drop old caches (and to re-download the offline pages after a deploy).
const VERSION = "v31";
const SHELL_CACHE = `thirdeye-shell-${VERSION}`;
const STATIC_CACHE = `thirdeye-static-${VERSION}`;
const PAGES_CACHE = `thirdeye-pages-${VERSION}`;
// Map tiles, styles, sprites and fonts already seen (OpenFreeMap, public data): kept across versions so the maps still
// show offline where the phone has been. Capped; the oldest go first.
const TILE_CACHE = "thirdeye-tiles-v1";
const TILE_ORIGIN = "https://tiles.openfreemap.org";
const TILE_MAX = 4000;
const OFFLINE_URL = "/offline";
const OFFLINE_PLANS = "/offline/plans";
const OFFLINE_LOGISTICS = "/offline/logistique";
const OFFLINE_CAMPAIGNS = "/offline/campagnes";
// Module 6 (Engagement client): assisted survey capture keeps working from what the phone saved.
const OFFLINE_ENGAGEMENT = "/offline/engagement";
const OFFLINE_TEAM = "/offline/equipe";
// Set when a Project Manager's app keeps their team copy (message "team-copy"), gone at logout with the pages cache:
// only then do their pages go to the team copy offline, never another role's.
const TEAM_COPY_MARK = "/__team-copy";
// Pages opened from a link without an account (lot 2/4, counting: lot 5): one copy each, told the link's token with ?t=.
const LINK_PAGES = ["/livraison", "/reception", "/comptage"];

/** Agent pages readable offline: the last version seen online is shown, read-only, when the network is gone. */
const OFFLINE_PAGES = ["/app/missions/disponibles", "/app/mes-candidatures", "/app/profil", "/app/missions", "/app/rapports"];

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
        await precachePage(cache, OFFLINE_URL);
        await cache.addAll(["/icons/icon-192.png"]);
        // Never blocks the install: without them, these pages fall back to the plain offline page.
        await Promise.all([OFFLINE_PLANS, OFFLINE_LOGISTICS, OFFLINE_CAMPAIGNS, OFFLINE_ENGAGEMENT, OFFLINE_TEAM, ...LINK_PAGES.map((p) => `${p}/offline`)].map((p) => precachePage(cache, p).catch(() => {})));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("thirdeye-") && ![SHELL_CACHE, STATIC_CACHE, PAGES_CACHE, TILE_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Bumped at logout: a save still in flight when the user logs out must not put their page back.
let generation = 0;
let lastRefresh = 0;
// Serialize private-page writes with logout, including Cache.put operations already in flight.
let pageWrites = Promise.resolve();

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  // Logout: the saved agent pages hold that user's data.
  if (type === "clear-user-data") {
    generation++;
    lastRefresh = 0;
    pageWrites = pageWrites.then(() => caches.delete(PAGES_CACHE));
    event.waitUntil(pageWrites);
  }
  // An agent's page is open: download the agent pages. In-app links fetch data only (no page navigation goes through
  // the fetch handler below), so without this a page the agent only reached through the menu would not be saved.
  if (type === "team-copy") {
    event.waitUntil(caches.open(PAGES_CACHE).then((c) => c.put(TEAM_COPY_MARK, new Response("1"))));
  }
  if (type === "save-offline-pages" && Date.now() - lastRefresh > 30_000) {
    lastRefresh = Date.now();
    event.waitUntil(refreshOfflinePages());
  }
});

async function refreshOfflinePages() {
  const startedAt = generation;
  await Promise.all(
    OFFLINE_PAGES.map(async (path) => {
      const res = await fetch(path, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
      // A redirect means signed out or another role (e.g. to /connexion): nothing to keep.
      if (res && res.ok && !res.redirected) await savePage(path, res, startedAt);
    }),
  );
}

/** Drops the oldest map files once the cache is over its cap (keys come back oldest first). */
async function trimTiles() {
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - TILE_MAX)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET") return;

  // Map files: styles and tile indexes (JSON) network first so they stay current; tiles, sprites and fonts cache first.
  if (url.origin === TILE_ORIGIN) {
    const fresh = () => fetch(request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(TILE_CACHE).then((c) => c.put(request, copy)).then(() => { if (Math.random() < 0.02) trimTiles(); });
      }
      return res;
    });
    const isJson = !/\.(pbf|png|webp|jpg)$/.test(url.pathname);
    event.respondWith(isJson ? fresh().catch(() => caches.match(request)) : caches.match(request).then((hit) => hit || fresh()));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // always straight to the network

  // Pages: network first. A saved agent page (OFFLINE_PAGES) is refreshed on every visit and shown when offline.
  // Offline, a plans or logistics page goes to its offline page (logistics is told which page it replaces, ?from=),
  // a link page to its offline copy (?t=); any other page falls back to the offline screen.
  if (request.mode === "navigate") {
    const savable = OFFLINE_PAGES.includes(url.pathname);
    const network = fetch(request).then((res) => {
      if (res.status >= 500) throw new Error("Server unavailable");
      return res;
    });
    event.respondWith(
      network.catch(async () => {
        // An agent page kept for offline use (saved only when the promoter's app asks, "save-offline-pages", never on a
        // visit: a Project Manager opening the same address never leaves their team's data on the device).
        const kept = savable && (await caches.match(url.pathname, { cacheName: PAGES_CACHE }));
        if (kept) return kept;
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
        // Engagement client: its offline page lists what was saved on this phone (the page it replaces is passed in ?from=).
        const engagement = await caches.match(OFFLINE_ENGAGEMENT);
        if (engagement && url.pathname === OFFLINE_ENGAGEMENT) return engagement;
        if (engagement && url.pathname.startsWith("/app/engagement")) return Response.redirect(`${self.location.origin}${OFFLINE_ENGAGEMENT}?from=${encodeURIComponent(url.pathname)}`, 302);
        const link = LINK_PAGES.find((p) => url.pathname.startsWith(`${p}/`));
        const copy = link && (await caches.match(`${link}/offline`));
        if (copy && url.pathname === `${link}/offline`) return copy;
        if (copy) return Response.redirect(`${self.location.origin}${link}/offline?t=${encodeURIComponent(url.pathname.slice(link.length + 1))}`, 302);
        // A Project Manager page (dashboard, team, missions, map, reports) goes to their team's offline copy.
        const team = await caches.match(OFFLINE_TEAM);
        if (team && url.pathname === OFFLINE_TEAM) return team;
        const pm = await caches.match(TEAM_COPY_MARK, { cacheName: PAGES_CACHE });
        if (team && pm && /^\/app(\/(teams|missions|map|rapports)(\/.*)?)?\/?$/.test(url.pathname)) return Response.redirect(`${self.location.origin}${OFFLINE_TEAM}`, 302);
        return (await caches.match(OFFLINE_URL)) ?? new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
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
async function savePage(path, res, startedAt) {
  const html = await res.clone().text();
  if (startedAt !== generation) return; // logged out meanwhile
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])].filter(isImmutable);
  const statics = await caches.open(STATIC_CACHE);
  await Promise.all(assets.map(async (a) => (await statics.match(a)) || statics.add(a).catch(() => {})));
  pageWrites = pageWrites.catch(() => {}).then(async () => {
    if (startedAt !== generation) return;
    const pages = await caches.open(PAGES_CACHE);
    await pages.put(path, res);
  });
  await pageWrites;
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
