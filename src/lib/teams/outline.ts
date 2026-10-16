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
