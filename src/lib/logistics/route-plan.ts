// Delivery run maths (lot 2): pure functions, no I/O.

export type LatLng = { lat: number; lng: number };

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Compass heading from a to b, in degrees (0 = north, 90 = east): where the truck points when the GPS gives none. */
export function bearing(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const pathKm = (points: LatLng[]) => points.slice(1).reduce((km, p, i) => km + haversineKm(points[i], p), 0);

/**
 * Stops in the order that drives the least, starting from the depot (an open run: no way back). Nearest stop first, then
 * 2-opt (reverse a stretch while that shortens the run). Stops without a pin go last, in the order given.
 * ponytail: straight-line distances; switch to road distances (OSRM) if the times turn out wrong.
 */
export function planRoute<T extends { id: string; location: LatLng | null }>(start: LatLng | null, stops: T[]) {
  const pinned = stops.filter((s): s is T & { location: LatLng } => s.location !== null);
  const unpinned = stops.filter((s) => s.location === null).map((s) => s.id);
  const left = [...pinned];
  const path: (T & { location: LatLng })[] = [];
  let here = start ?? left[0]?.location ?? null;
  while (left.length && here) {
    const from = here;
    left.sort((a, b) => haversineKm(from, a.location) - haversineKm(from, b.location));
    const next = left.shift()!;
    path.push(next);
    here = next.location;
  }
  const head = start ? [start] : [];
  const len = (p: typeof path) => pathKm([...head, ...p.map((s) => s.location)]);
  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < path.length - 1; i++) {
      for (let j = i + 1; j < path.length; j++) {
        const tried = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
        if (len(tried) < len(path) - 1e-9) { path.splice(0, path.length, ...tried); improved = true; }
      }
    }
  }
  return { order: [...path.map((s) => s.id), ...unpinned], unpinned, distanceKm: Math.round(len(path) * 10) / 10 };
}

/** Length of a run in the given order (stops without a pin are skipped). */
export function routeKm(start: LatLng | null, stops: (LatLng | null)[]) {
  const points = [start, ...stops].filter((p): p is LatLng => p !== null);
  return Math.round(pathKm(points) * 10) / 10;
}

export const CITY_KMH = 35;
export const STOP_MINUTES = 10;

/**
 * Expected arrival at each stop still to visit, from where the driver is now: city speed plus a fixed time per stop.
 * Visited stops, and those without a pin, get null.
 */
export function etas(from: LatLng, at: Date, stops: { id: string; location: LatLng | null; done: boolean }[]) {
  const out = new Map<string, Date | null>();
  let t = at.getTime();
  let here = from;
  for (const s of stops) {
    if (s.done || !s.location) { out.set(s.id, null); continue; }
    t += (haversineKm(here, s.location) / CITY_KMH) * 3_600_000;
    out.set(s.id, new Date(t));
    t += STOP_MINUTES * 60_000;
    here = s.location;
  }
  return out;
}
