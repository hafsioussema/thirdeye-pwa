import { Deck, MapView, type MapViewState } from "@deck.gl/core";
import { Tile3DLayer } from "@deck.gl/geo-layers";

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

export type Google3D = { setCamera: (camera: CameraState) => void; destroy: () => void };

/**
 * `parent` is placed right above the map's canvas (and below its markers). `onCredits` receives the data attributions
 * of the tiles on screen, most frequent first, every time they change. Rejects if Google refuses the key (wrong key,
 * API not enabled, no billing), so the caller can fall back to the drawn map.
 */
export async function createGoogle3D(parent: HTMLDivElement, access: PhotoAccess, onCredits: (credits: string) => void): Promise<Google3D> {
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

  const deck = new Deck({
    parent,
    style: { position: "absolute", top: "0", left: "0", width: "100%", height: "100%", pointerEvents: "none" },
    views: new MapView({ id: "photo", farZMultiplier: 4 }),
    controller: false,
    useDevicePixels: true,
    layers: [
      new Tile3DLayer({
        id: "google-3d",
        data: rootUrl,
        loadOptions: {
          fetch: load,
          tileset: {
            maximumScreenSpaceError: 16,
            maximumMemoryUsage: 512,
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
        pickable: "3d",
        onTileLoad: () => measureSoon(),
      }),
    ],
  });

  let timer: number | undefined;
  function measureSoon() {
    window.clearTimeout(timer);
    timer = window.setTimeout(measure, 400);
  }

  async function measure() {
    if (!camera) return;
    const { width, height } = parent.getBoundingClientRect();
    const pad = camera.padding;
    const x = pad.left + (width - pad.left - pad.right) / 2;
    const y = pad.top + (height - pad.top - pad.bottom) / 2;
    const info = await deck.pickObjectAsync({ x, y, unproject3D: true }).catch(() => null);
    const z = info?.coordinate?.[2];
    if (typeof z !== "number" || !Number.isFinite(z)) return;
    // `coordinate` is in world space: z is the ground's height, whatever the current lift.
    if (Math.abs(z - ground) < 0.5) return;
    ground = z;
    measuredAt = { longitude: camera.longitude, latitude: camera.latitude };
    deck.setProps({ viewState: viewState(camera) });
  }

  return {
    setCamera(c) {
      camera = c;
      deck.setProps({ viewState: viewState(c) });
      // Far from the last measurement (another store): measure the ground again once tiles are there.
      if (!measuredAt || Math.abs(measuredAt.longitude - c.longitude) + Math.abs(measuredAt.latitude - c.latitude) > 0.005) measureSoon();
    },
    destroy() {
      window.clearTimeout(timer);
      deck.finalize();
    },
  };
}
