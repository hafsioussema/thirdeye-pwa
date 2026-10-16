import { Deck, MapView, type MapViewState, type Viewport } from "@deck.gl/core";
import { Tile3DLayer } from "@deck.gl/geo-layers";
import { LineLayer, PathLayer, SolidPolygonLayer } from "@deck.gl/layers";
import { centreOf, grow, inside, metresPerDegree, type Ring } from "@/lib/teams/outline";

// Google Photorealistic 3D Tiles (the real buildings, photographed in 3D) drawn with deck.gl on top of the MapLibre
// map and moved with its camera, so markers, the store sheet and the camera flights keep working.
// Policies (https://developers.google.com/maps/documentation/tile/policies): show "Google Maps" plus every tile's
// copyright, aggregated and sorted on one line; never store, cache or extract the content (it is only displayed).
// Loaded only when the PM picks "3D photo" and access is configured: a Google Maps Platform key (GOOGLE_MAPS_API_KEY,
// needs a billing account) or a free Cesium ion token (CESIUM_ION_TOKEN), which streams the same Google tiles through
// Cesium ion (community plan: personal, non-commercial and unfunded educational use, 1,000 root loads a month).

const ROOT = "https://tile.googleapis.com/v1/3dtiles/root.json";
/** Cesium ion's asset for Google Photorealistic 3D Tiles. */
const ION_ASSET = "https://api.cesium.com/v1/assets/2275207/endpoint";

export type PhotoAccess = { provider: "google"; key: string } | { provider: "ion"; token: string };

/** Where the root tileset is and how to ask for tiles. Through ion, the Google URL comes with its own key in the query. */
async function resolveRoot(access: PhotoAccess): Promise<{ url: string; headers: Record<string, string> }> {
  if (access.provider === "google") return { url: ROOT, headers: { "X-GOOG-API-KEY": access.key } };
  const res = await fetch(ION_ASSET, { headers: { Authorization: `Bearer ${access.token}` } });
  if (!res.ok) throw new Error(`Cesium ion refused the token (${res.status})`);
  const info = (await res.json()) as { url?: string; options?: { url?: string } };
  const url = info.options?.url ?? info.url;
  if (!url?.startsWith(ROOT)) throw new Error("Cesium ion did not return the Google 3D Tiles URL");
  return { url, headers: {} };
}

export type CameraState = { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number; padding: { top: number; bottom: number; left: number; right: number } };

/** A team store on the photo: its building outline ([lng, lat] ring), chosen or not. The chosen one is highlighted. */
export type PhotoStore = { key: string; ring: Ring; selected: boolean };

export type Google3D = { setCamera: (camera: CameraState) => void; setStores: (stores: PhotoStore[]) => void; destroy: () => void };

/** "#FF6B4A" → [255, 107, 74]. */
const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Distance in metres between two [lng, lat] points. */
function metres(a: readonly number[], b: readonly number[]) {
  const k = metresPerDegree(a[1]);
  return Math.hypot((b[0] - a[0]) * k.x, (b[1] - a[1]) * k.y);
}

/** At most `n` of the ring's points, spread along it (an outline can have up to 200). */
function spread(ring: Ring, n: number): Ring {
  const open = ring.slice(0, -1);
  const step = Math.max(1, open.length / n);
  return Array.from({ length: Math.min(n, open.length) }, (_, i) => open[Math.floor(i * step)]);
}

/** The outline's real corners (where it turns by more than 25°), for the vertical edges of the highlight. */
function corners(ring: Ring): Ring {
  const open = ring.slice(0, -1);
  const k = metresPerDegree(open[0][1]);
  return open.filter((p, i) => {
    const a = open[(i + open.length - 1) % open.length];
    const b = open[(i + 1) % open.length];
    const turn = Math.atan2((p[1] - a[1]) * k.y, (p[0] - a[0]) * k.x) - Math.atan2((b[1] - p[1]) * k.y, (b[0] - p[0]) * k.x);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > (25 * Math.PI) / 180;
  });
}

const percentile = (values: number[], q: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))];

/**
 * `parent` is placed right above the map's canvas (and below its markers). `onCredits` receives the data attributions
 * of the tiles on screen, most frequent first, every time they change. Rejects if Google refuses the key (wrong key,
 * API not enabled, no billing), so the caller can fall back to the drawn map; `onLost` is called if the browser takes
 * the graphics context away later (usually a phone out of graphics memory), for the same fallback.
 */
export async function createGoogle3D(parent: HTMLDivElement, access: PhotoAccess, onCredits: (credits: string) => void, onLost: () => void): Promise<Google3D> {
  // Fetch the root tileset ourselves, once: a refused key fails here instead of inside deck.gl, and the layer reuses
  // this response instead of asking again (root requests are what Google and ion count).
  const { url: rootUrl, headers } = await resolveRoot(access);
  const root = await fetch(rootUrl, { headers });
  if (!root.ok) throw new Error(`Google 3D Tiles refused the request (${root.status})`);
  const rootBody = await root.text();
  // loaders.gl copies the root URL's query (the key through ion, the session) onto every tile request.
  const cachedRoot = () => {
    const res = new Response(rootBody, { headers: { "content-type": "application/json" } });
    // loaders.gl tells a tileset from a tile by the response URL (".json"), which a built Response doesn't have.
    Object.defineProperty(res, "url", { value: rootUrl });
    return res;
  };
  const load = (url: string, init?: RequestInit) =>
    url === rootUrl
      ? Promise.resolve(cachedRoot())
      : fetch(url, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), ...headers } });

  // Google's heights are above the ellipsoid, MapLibre's camera looks at altitude 0: once tiles are on screen we
  // measure the ground under the centre and lift the deck camera by that much, so both line up.
  let ground = 0;
  let measuredAt: { longitude: number; latitude: number } | null = null;
  let camera: CameraState | null = null;
  let lastCredits = "";

  const viewState = (c: CameraState): MapViewState & { padding: CameraState["padding"] } => ({
    ...c,
    maxPitch: 85,
    maxZoom: 24,
    position: [0, 0, ground],
  });

  // Phones and small tablets (touch, narrow, or little memory) get a lighter photo: coarser far tiles, a smaller tile
  // cache and fewer pixels, so mobile browsers don't run out of graphics memory and close the page.
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const light = window.matchMedia("(pointer: coarse), (max-width: 1023px)").matches || (memory !== undefined && memory <= 4);

  // Props kept as one object so re-creating the layers (to update the highlight) never reloads the tileset.
  const tileProps = {
    id: "google-3d",
    data: rootUrl,
    loadOptions: {
      fetch: load,
      tileset: {
        // Lower = sharper near the camera (more tile data, same number of billed root loads). In MB for the memory.
        maximumScreenSpaceError: light ? 14 : 8,
        maximumMemoryUsage: light ? 320 : 1024,
        memoryAdjustedScreenSpaceError: true,
        onTraversalComplete: (tiles: { content?: { gltf?: { asset?: { copyright?: string } } } }[]) => {
          const counts = new Map<string, number>();
          for (const tile of tiles) {
            for (const part of (tile.content?.gltf?.asset?.copyright ?? "").split(";")) {
              const credit = part.trim();
              if (credit) counts.set(credit, (counts.get(credit) ?? 0) + 1);
            }
          }
          const credits = [...counts].sort((a, b) => b[1] - a[1]).map(([c]) => c).join("; ");
          if (credits !== lastCredits) {
            lastCredits = credits;
            onCredits(credits);
          }
          return tiles;
        },
      },
    },
    pickable: "3d" as const,
    onTileLoad: () => {
      tilesChanged = true;
      measureSoon();
    },
  };

  let stores: PhotoStore[] = [];
  /** The street and roof heights of the store buildings, measured on the photo (in the tiles' metres). */
  const heights = new Map<string, { base: number; top: number }>();
  /** Stores whose heights came out the same twice in a row: no more measuring (it costs frames, e.g. during the tour). */
  const settled = new Set<string>();
  let tilesChanged = true;

  /**
   * The photo tiles, then the chosen store's building in a coral glass case: tinted walls and roof, its corners, its
   * footprint on the street, and its roof edge drawn over everything, so the exact building reads at a glance.
   */
  const layers = () => {
    const chosen = stores.find((s) => s.selected);
    const h = chosen && heights.get(chosen.key);
    if (!chosen || !h) return [new Tile3DLayer(tileProps)];
    const accent = rgb(getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    const shell = grow(chosen.ring, 1.5); // just outside the walls, so the case never flickers into them
    const base = h.base - 0.5;
    const top = h.top + 1;
    const at = (z: number) => shell.map(([lng, lat]) => [lng, lat, z]);
    const glass = { depthWriteEnabled: false };
    return [
      new Tile3DLayer(tileProps),
      new SolidPolygonLayer({ id: "store-glass", data: [at(base)], getPolygon: (d) => d, extruded: true, getElevation: top - base, getFillColor: [...accent, 70], material: false, parameters: { ...glass, cullMode: "back" } }),
      new LineLayer({ id: "store-corners", data: corners(shell), getSourcePosition: ([lng, lat]) => [lng, lat, base], getTargetPosition: ([lng, lat]) => [lng, lat, top], getColor: [...accent, 230], getWidth: 2, widthUnits: "pixels", parameters: glass }),
      new PathLayer({ id: "store-footprint", data: [at(base + 0.3)], getPath: (d) => d, getColor: [...accent, 230], getWidth: 2.5, widthUnits: "pixels", parameters: glass }),
      new PathLayer({ id: "store-roof-edge", data: [at(top)], getPath: (d) => d, getColor: [...accent, 255], getWidth: 3, widthUnits: "pixels", jointRounded: true, parameters: { ...glass, depthCompare: "always" } }),
    ];
  };

  const deck = new Deck({
    parent,
    style: { position: "absolute", top: "0", left: "0", width: "100%", height: "100%", pointerEvents: "none" },
    views: new MapView({ id: "photo", farZMultiplier: 4 }),
    controller: false,
    useDevicePixels: light ? Math.min(window.devicePixelRatio, 1.5) : true,
    layers: layers(),
  });

  // The context-lost event does not bubble, but the capture phase still passes through `parent`.
  const lost = () => onLost();
  parent.addEventListener("webglcontextlost", lost, true);

  let timer: number | undefined;
  let due = 0;
  let busy = false;
  // Set by destroy(): a measurement still awaiting a pick must not touch the finalized deck (switching layers mid-way).
  let gone = false;
  /** Once things are quiet for 400 ms, or 1.5 s after the first call at the latest (the camera never rests in a tour). */
  function measureSoon() {
    window.clearTimeout(timer);
    const now = performance.now();
    due ||= now + 1500;
    timer = window.setTimeout(() => {
      due = 0;
      void measure();
    }, Math.min(400, due - now));
  }

  /**
   * Where the photo is at this point: the line of sight through it (at height z) first meets the photo somewhere;
   * looking again at that height lands on the point itself when the surface there is flat (two or three looks).
   */
  async function surfaceAt(viewport: Viewport, p: [number, number], z: number) {
    let at: [number, number, number] | null = null;
    for (let look = 0; look < 3; look++) {
      if (gone) return null;
      const [x, y] = viewport.project([p[0], p[1], z]);
      if (!(x >= 0 && y >= 0 && x <= viewport.width && y <= viewport.height)) return null;
      const info = await deck.pickObjectAsync({ x, y, unproject3D: true }).catch(() => null);
      const c = info?.coordinate;
      if (!c || c.length < 3 || !Number.isFinite(c[2])) return null;
      at = c as [number, number, number];
      if (metres(p, at) < 1.5) break;
      z = at[2];
    }
    return at && metres(p, at) < 4 ? at : null;
  }

  async function measure() {
    if (!camera || gone) return;
    if (busy) return measureSoon(); // after the measurement in progress
    busy = true;
    try {
      const chosen = stores.find((s) => s.selected);
      const centre = chosen && centreOf(chosen.ring);
      // Only close to the store: from afar (during the flight) its tiles are still coarse.
      const near = centre !== undefined && metres([camera.longitude, camera.latitude], [centre.lng, centre.lat]) < 200;
      if (chosen && near && !settled.has(chosen.key) && (tilesChanged || !heights.has(chosen.key))) {
        tilesChanged = false; // finer tiles arriving meanwhile set it again
        await measureStore(chosen);
      }
      // At the chosen store the map's ground is its roof, so its marker stands on the building; elsewhere it is the
      // photo under the centre of the view.
      const h = chosen && heights.get(chosen.key);
      if (h && near) lift(h.top, camera);
      else await measureGround(camera);
    } finally {
      busy = false;
    }
  }

  function lift(z: number, c: CameraState) {
    if (gone || Math.abs(z - ground) < 0.5) return;
    ground = z;
    measuredAt = { longitude: c.longitude, latitude: c.latitude };
    deck.setProps({ viewState: viewState(c) });
  }

  async function measureGround(c: CameraState) {
    if (gone) return;
    const { width, height } = parent.getBoundingClientRect();
    const pad = c.padding;
    const x = pad.left + (width - pad.left - pad.right) / 2;
    const y = pad.top + (height - pad.top - pad.bottom) / 2;
    const info = await deck.pickObjectAsync({ x, y, unproject3D: true }).catch(() => null);
    const z = info?.coordinate?.[2];
    // `coordinate` is in world space: z is the ground's height, whatever the current lift.
    if (typeof z === "number" && Number.isFinite(z)) lift(z, c);
  }

  /** The chosen store's street and roof heights, read on the photo around its outline and inside it. */
  async function measureStore(store: PhotoStore) {
    if (gone) return;
    const viewport = deck.getViewports()[0];
    if (!viewport) return;
    const walls = grow(store.ring, 1.5);
    const streets: number[] = [];
    for (const p of spread(grow(store.ring, 5), 12)) {
      const at = await surfaceAt(viewport, p, ground);
      if (at && !inside(walls, [at[0], at[1]])) streets.push(at[2]);
    }
    const c = centreOf(store.ring);
    const roofPoints = [[c.lng, c.lat] as [number, number], ...spread(store.ring, 8).map(([lng, lat]) => [(c.lng + lng) / 2, (c.lat + lat) / 2] as [number, number])];
    const roofs: number[] = [];
    const guess = streets.length ? Math.min(...streets) + 8 : ground;
    for (const p of roofPoints.filter((p) => inside(store.ring, p))) {
      const at = await surfaceAt(viewport, p, guess);
      if (at && inside(store.ring, [at[0], at[1]])) roofs.push(at[2]);
    }
    if (gone || (!roofs.length && !streets.length)) return;
    // The street's lower side (trees and cars stand above it); the main roof, without what stands on it.
    const base = streets.length ? percentile(streets, 0.2) : percentile(roofs, 0.5) - 8;
    const top = Math.max(roofs.length ? percentile(roofs, 0.6) : base + 8, base + 3);
    const was = heights.get(store.key);
    if (was && Math.abs(was.base - base) < 0.3 && Math.abs(was.top - top) < 0.3) return void settled.add(store.key);
    heights.set(store.key, { base, top });
    deck.setProps({ layers: layers() });
  }

  return {
    setCamera(c) {
      if (gone) return;
      camera = c;
      deck.setProps({ viewState: viewState(c) });
      // Far from the last measurement (another store), or the chosen store not measured yet: measure once tiles are there.
      const far = !measuredAt || Math.abs(measuredAt.longitude - c.longitude) + Math.abs(measuredAt.latitude - c.latitude) > 0.005;
      const chosen = stores.find((s) => s.selected);
      if (far || (chosen && !heights.has(chosen.key))) measureSoon();
    },
    setStores(next) {
      if (gone) return;
      stores = next;
      deck.setProps({ layers: layers() });
      measureSoon();
    },
    destroy() {
      gone = true;
      window.clearTimeout(timer);
      parent.removeEventListener("webglcontextlost", lost, true);
      deck.finalize();
    },
  };
}
