// How a team store looks in 3D on the Team map, and where the store view's camera stands.
//
// * With the real building outline (from OpenStreetMap, picked when the pin was dropped): that exact footprint is
//   extruded, with a grey roof, and the coral sign band, the glass entrance and the canopy go on its real facade (the
//   longest wall, preferring one that faces the usual camera). The camera then looks straight at that facade.
// * Without an outline: a generic hypermarket built around the pin (hall, sign band, entrance, rooftop units, car park
//   with bays, sign totem), facing the default camera.
//
// Geometry is computed in local metres around the pin: x to the east, y to the north.

export type KitPart = "hall" | "cap" | "sign" | "glass" | "canopy" | "roof" | "parking" | "bay" | "pole" | "panel";

export type StoreShape = {
  /** Extruded boxes for the fill-extrusion layer (`part`, `base`, `height`, `selected` properties). */
  features: (selected: boolean) => GeoJSON.Feature[];
  /** The name panel on the sign band: [lng, lat, altitude] bottom-left, bottom-right, top-right, top-left (as seen from outside). */
  sign: [number, number, number][];
  /** What the store view looks at: the facade. */
  focus: [number, number];
  /** Camera bearing of the store view, facing the facade. */
  bearing: number;
  /** Zoom of the store view, so the whole building fits. */
  zoom: number;
  /** The inside, in local metres around the pin, for the store plan (`store-floor.ts`). */
  floor: Floor;
};

/** The shop floor: its outline, the middle of the facade, and two directions (along the facade, into the store). */
export type Floor = { ring: Vec[]; door: Vec; right: Vec; inward: Vec };

type Store = { key: string; lat: number; lng: number; footprint?: [number, number][] | null };
export type Vec = { x: number; y: number };
type Box = { part: KitPart; c: Vec; u: Vec; w: number; d: number; base: number; height: number };

const METRES_PER_DEGREE = 111_320;
/** Default camera bearing of the store view; the generic hypermarket's facade faces it. */
export const DEFAULT_BEARING = -28;

const add = (a: Vec, b: Vec, k = 1): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const unit = (a: Vec): Vec => {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
};
/** Bearing (degrees clockwise from north) of a direction in the local frame. */
const bearingOf = (v: Vec) => (Math.atan2(v.x, v.y) * 180) / Math.PI;
/** Direction for a bearing. */
const fromBearing = (deg: number): Vec => ({ x: Math.sin((deg * Math.PI) / 180), y: Math.cos((deg * Math.PI) / 180) });

export function frame(store: Store) {
  const cos = Math.cos((store.lat * Math.PI) / 180);
  return {
    toLocal: ([lng, lat]: [number, number]): Vec => ({ x: (lng - store.lng) * METRES_PER_DEGREE * cos, y: (lat - store.lat) * METRES_PER_DEGREE }),
    toLngLat: (p: Vec): [number, number] => [store.lng + p.x / (METRES_PER_DEGREE * cos), store.lat + p.y / METRES_PER_DEGREE],
  };
}

/** A box along direction `u` (its width), `d` deep, centred on `c`. */
function boxRing(b: Box, toLngLat: (p: Vec) => [number, number]) {
  const n = { x: -b.u.y, y: b.u.x };
  const corners = [
    add(add(b.c, b.u, -b.w / 2), n, -b.d / 2), add(add(b.c, b.u, b.w / 2), n, -b.d / 2),
    add(add(b.c, b.u, b.w / 2), n, b.d / 2), add(add(b.c, b.u, -b.w / 2), n, b.d / 2),
  ].map(toLngLat);
  corners.push(corners[0]);
  return corners;
}

const feature = (store: Store, part: KitPart, ring: [number, number][], base: number, height: number, selected: boolean): GeoJSON.Feature => ({
  type: "Feature",
  properties: { key: store.key, part, base, height, selected: selected ? 1 : 0 },
  geometry: { type: "Polygon", coordinates: [ring] },
});

/** Name panel corners on a facade: centre `c`, `right` = direction to the viewer's right, from `bottom` to `top` metres. */
function panel(c: Vec, right: Vec, width: number, bottom: number, top: number, toLngLat: (p: Vec) => [number, number]): [number, number, number][] {
  const left = toLngLat(add(c, right, -width / 2));
  const rightEnd = toLngLat(add(c, right, width / 2));
  return [[...left, bottom], [...rightEnd, bottom], [...rightEnd, top], [...left, top]];
}

/** The real building: its footprint in 3D, the shop front on its facade. */
function realShape(store: Store, outline: [number, number][]): StoreShape | null {
  const { toLocal, toLngLat } = frame(store);
  const ring = outline.map(toLocal);
  if (ring.length > 1 && Math.hypot(ring[0].x - ring.at(-1)!.x, ring[0].y - ring.at(-1)!.y) < 0.01) ring.pop();
  if (ring.length < 3) return null;

  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.y - b.x * a.y;
  }
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));

  // Facade: the longest wall, preferring one that faces the usual camera direction.
  const towardsCamera = fromBearing(DEFAULT_BEARING + 180);
  let best: { mid: Vec; out: Vec; length: number; score: number } | null = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 6) continue;
    const along = unit({ x: b.x - a.x, y: b.y - a.y });
    const out = area > 0 ? { x: along.y, y: -along.x } : { x: -along.y, y: along.x }; // outward normal
    const score = length * (1 + 0.35 * (out.x * towardsCamera.x + out.y * towardsCamera.y));
    if (!best || score > best.score) best = { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, out, length, score };
  }
  if (!best) return null;

  const { mid, out, length } = best;
  const height = Math.min(14, Math.max(5, 4 + size * 0.05));
  const right = { x: -out.y, y: out.x }; // the viewer looks along -out; their right hand points this way
  const at = (k: number) => add(mid, out, k);
  const signBase = height * 0.62;
  const door = Math.min(6, height * 0.55);
  const front: Box[] = [
    { part: "sign", c: at(0.6), u: right, w: Math.min(length * 0.85, 100), d: 1.2, base: signBase, height: height + 0.6 },
    ...(length >= 20 ? [{ part: "glass" as const, c: at(0.7), u: right, w: Math.min(22, length * 0.4), d: 1.4, base: 0, height: door }] : []),
    ...(length >= 30 ? [{ part: "canopy" as const, c: at(4.6), u: right, w: Math.min(28, length * 0.5), d: 8, base: door, height: door + 0.8 }] : []),
  ];
  const footprint = ring.map(toLngLat);
  footprint.push(footprint[0]);

  return {
    features: (selected) => [
      feature(store, "hall", footprint, 0, height, selected),
      feature(store, "cap", footprint, height, height + 0.3, selected), // grey roof on top of the real outline
      ...front.map((b) => feature(store, b.part, boxRing(b, toLngLat), b.base, b.height, selected)),
    ],
    // As wide as the lettering needs (about 19 × its height), never wider than most of the wall.
    sign: panel(at(1.25), right, Math.min(length * 0.8, (height - 0.2 - signBase) * 19), signBase + 0.4, height + 0.2, toLngLat),
    focus: toLngLat(mid),
    bearing: bearingOf({ x: -out.x, y: -out.y }),
    zoom: Math.min(18.6, Math.max(16.2, 18.4 - Math.log2(size / 70))),
    floor: { ring, door: mid, right, inward: { x: -out.x, y: -out.y } },
  };
}

// Generic hypermarket, facade on the south side before turning (local y < 0).
const BAYS: [number, number][] = [-42, -60].flatMap((y) => Array.from({ length: 17 }, (_, i) => [-48 + i * 6, y] as [number, number]));
const KIT: { part: KitPart; x: number; y: number; w: number; d: number; base: number; height: number }[] = [
  { part: "parking", x: 0, y: -52, w: 108, d: 44, base: 0, height: 0.2 },
  ...BAYS.map(([x, y]) => ({ part: "bay" as const, x, y, w: 0.3, d: 5, base: 0.2, height: 0.3 })),
  { part: "hall", x: 0, y: 10, w: 110, d: 70, base: 0, height: 11 },
  { part: "cap", x: 0, y: 10.5, w: 108, d: 68, base: 11, height: 11.4 },
  { part: "sign", x: 0, y: -25.4, w: 104, d: 1.2, base: 7, height: 11.8 },
  { part: "glass", x: 0, y: -25.6, w: 22, d: 1.4, base: 0, height: 6 },
  { part: "canopy", x: 0, y: -29.5, w: 28, d: 8, base: 6, height: 6.8 },
  { part: "roof", x: -30, y: 20, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "roof", x: -10, y: 32, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "roof", x: 15, y: 18, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "roof", x: 36, y: 30, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "pole", x: 62, y: -28, w: 0.9, d: 0.9, base: 0, height: 12 },
  { part: "panel", x: 62, y: -28, w: 5, d: 1.2, base: 8, height: 13 },
];

function genericShape(store: Store): StoreShape {
  const { toLngLat } = frame(store);
  // Turn the kit so its facade (local south) faces the default camera.
  const a = (DEFAULT_BEARING * Math.PI) / 180;
  const turn = (p: Vec): Vec => ({ x: p.x * Math.cos(a) + p.y * Math.sin(a), y: -p.x * Math.sin(a) + p.y * Math.cos(a) });
  const right = turn({ x: 1, y: 0 });
  return {
    features: (selected) =>
      KIT.map((k) => feature(store, k.part, boxRing({ ...k, c: turn({ x: k.x, y: k.y }), u: right }, toLngLat), k.base, k.height, selected)),
    sign: panel(turn({ x: 0, y: -26.3 }), right, 76, 7.4, 11.4, toLngLat),
    focus: toLngLat(turn({ x: 0, y: -22 })),
    bearing: DEFAULT_BEARING,
    zoom: 18.2,
    floor: {
      ring: [[-55, -25], [55, -25], [55, 45], [-55, 45]].map(([x, y]) => turn({ x, y })),
      door: turn({ x: 0, y: -25 }),
      right,
      inward: turn({ x: 0, y: 1 }),
    },
  };
}

/** The store's 3D shape: its real building when the outline is known, the generic hypermarket otherwise. */
export function storeShape(store: Store): StoreShape {
  return (store.footprint?.length ? realShape(store, store.footprint) : null) ?? genericShape(store);
}
