// A hypermarket in 3D, built from simple extruded boxes around the store's pin: main hall with a grey roof, coral sign band, glass
// entrance under a petrol canopy, rooftop units, a car park with bays, and a sign totem. No 3D model to download.
// Units are metres in a local frame: x to the east, y to the north, the facade on the south side (y < 0). The whole
// kit is turned by `facing` so the facade looks at the camera of the store view.

export type KitPart = "hall" | "cap" | "sign" | "glass" | "canopy" | "roof" | "parking" | "bay" | "pole" | "panel";

type Box = { part: KitPart; x: number; y: number; w: number; d: number; base: number; height: number };

const METRES_PER_DEGREE = 111_320;

/** Bays: two rows of light lines across the car park. */
const bays: Box[] = [-42, -60].flatMap((y) =>
  Array.from({ length: 17 }, (_, i) => ({ part: "bay" as const, x: -48 + i * 6, y, w: 0.3, d: 5, base: 0.2, height: 0.3 })),
);

const KIT: Box[] = [
  { part: "parking", x: 0, y: -52, w: 108, d: 44, base: 0, height: 0.2 },
  ...bays,
  { part: "hall", x: 0, y: 10, w: 110, d: 70, base: 0, height: 11 },
  { part: "cap", x: 0, y: 10.5, w: 108, d: 68, base: 11, height: 11.4 }, // grey roof, so the light hall stands out from above
  { part: "sign", x: 0, y: -25.4, w: 104, d: 1.2, base: 8.2, height: 11.6 },
  { part: "glass", x: 0, y: -25.6, w: 22, d: 1.4, base: 0, height: 6 },
  { part: "canopy", x: 0, y: -29.5, w: 28, d: 8, base: 6, height: 6.8 },
  { part: "roof", x: -30, y: 20, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "roof", x: -10, y: 32, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "roof", x: 15, y: 18, w: 8, d: 5, base: 11, height: 13.5 },
  { part: "roof", x: 36, y: 30, w: 8, d: 5, base: 11, height: 13.5 },
  // Sign totem beside the facade corner (not in front of the camera, where it would hide the store).
  { part: "pole", x: 62, y: -28, w: 0.9, d: 0.9, base: 0, height: 12 },
  { part: "panel", x: 62, y: -28, w: 5, d: 1.2, base: 8, height: 13 },
];

/** What the store view looks at: the facade, so the hall, the entrance and the car park all fit in the frame. */
const FACADE = { x: 0, y: -22 };

/** Local metres, turned clockwise by `facing` degrees, to [lng, lat] around the pin. */
function toLngLat(lat: number, lng: number, facing: number, x: number, y: number): [number, number] {
  const a = (facing * Math.PI) / 180;
  const east = x * Math.cos(a) + y * Math.sin(a);
  const north = -x * Math.sin(a) + y * Math.cos(a);
  return [lng + east / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180)), lat + north / METRES_PER_DEGREE];
}

/** The kit's boxes as GeoJSON polygons with `part`, `base` and `height` for a fill-extrusion layer. */
export function storeKit(store: { key: string; lat: number; lng: number }, selected: boolean, facing: number): GeoJSON.Feature[] {
  return KIT.map((b) => {
    const corners: [number, number][] = [
      [b.x - b.w / 2, b.y - b.d / 2], [b.x + b.w / 2, b.y - b.d / 2], [b.x + b.w / 2, b.y + b.d / 2], [b.x - b.w / 2, b.y + b.d / 2],
    ];
    const ring = corners.map(([x, y]) => toLngLat(store.lat, store.lng, facing, x, y));
    ring.push(ring[0]);
    return {
      type: "Feature",
      properties: { key: store.key, part: b.part, base: b.base, height: b.height, selected: selected ? 1 : 0 },
      geometry: { type: "Polygon", coordinates: [ring] },
    };
  });
}

/** [lng, lat] the store view centres on (the facade). */
export const facade = (store: { lat: number; lng: number }, facing: number) => toLngLat(store.lat, store.lng, facing, FACADE.x, FACADE.y);
