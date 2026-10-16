// Building outlines picked on the map (OpenStreetMap buildings), turned into what an assignment stores.

export type Ring = [number, number][];

const MAX_POINTS = 200; // matches the API limit (schemas.ts)
const round = (n: number) => Math.round(n * 1e6) / 1e6; // about 10 cm

/** Twice the signed area of a ring (lng/lat units, fine for comparing buildings and for the centroid). */
function doubleArea(ring: Ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a;
}

const closed = (ring: Ring): Ring => {
  const [first, last] = [ring[0], ring.at(-1)!];
  return first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
};

/**
 * The building's outline from a map feature: the largest outer ring of a Polygon or MultiPolygon, closed, rounded,
 * and thinned to at most 200 points. Null for anything else.
 */
export function outlineFrom(geometry: GeoJSON.Geometry): Ring | null {
  const rings =
    geometry.type === "Polygon" ? [geometry.coordinates[0]] :
    geometry.type === "MultiPolygon" ? geometry.coordinates.map((p) => p[0]) : [];
  let best: Ring | null = null;
  for (const raw of rings) {
    if (!raw || raw.length < 4) continue;
    const ring = closed(raw.map(([lng, lat]) => [round(lng), round(lat)] as [number, number]));
    if (!best || Math.abs(doubleArea(ring)) > Math.abs(doubleArea(best))) best = ring;
  }
  if (!best) return null;
  if (best.length <= MAX_POINTS) return best;
  const step = (best.length - 1) / (MAX_POINTS - 1);
  return closed(Array.from({ length: MAX_POINTS - 1 }, (_, i) => best![Math.floor(i * step)]));
}

/** Centre of a building outline (area-weighted), where the store pin goes. */
export function centreOf(ring: Ring): { lat: number; lng: number } {
  const r = closed(ring);
  const a = doubleArea(r);
  if (Math.abs(a) < 1e-14) return { lng: round(r[0][0]), lat: round(r[0][1]) };
  let x = 0;
  let y = 0;
  for (let i = 0; i < r.length - 1; i++) {
    const cross = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
    x += (r[i][0] + r[i + 1][0]) * cross;
    y += (r[i][1] + r[i + 1][1]) * cross;
  }
  return { lng: round(x / (3 * a)), lat: round(y / (3 * a)) };
}

/** Metres per degree of longitude and latitude near `lat` (flat-earth, exact enough at building scale). */
export const metresPerDegree = (lat: number) => ({ x: 111_320 * Math.cos((lat * Math.PI) / 180), y: 110_540 });

/** The outline pushed out by `metres` on every side, with mitred corners (capped on very sharp ones). */
export function grow(ring: Ring, metres: number): Ring {
  const r = closed(ring).slice(0, -1);
  const [lng0, lat0] = r[0];
  const k = metresPerDegree(lat0);
  const pts = r.map(([lng, lat]) => ({ x: (lng - lng0) * k.x, y: (lat - lat0) * k.y }));
  const side = doubleArea(closed(ring)) > 0 ? 1 : -1; // counter-clockwise: the outside is on the right of each edge
  const normal = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (side * (b.y - a.y)) / len, y: (side * (a.x - b.x)) / len };
  };
  const out = pts.map((p, i) => {
    const n1 = normal(pts[(i + pts.length - 1) % pts.length], p);
    const n2 = normal(p, pts[(i + 1) % pts.length]);
    const s = metres / Math.max(0.25, 1 + n1.x * n2.x + n1.y * n2.y);
    return [lng0 + (p.x + (n1.x + n2.x) * s) / k.x, lat0 + (p.y + (n1.y + n2.y) * s) / k.y] as [number, number];
  });
  return [...out, out[0]];
}

/** Whether a point ([lng, lat]) is inside the outline. */
export function inside(ring: Ring, [x, y]: [number, number]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
