// "Plan my visits": the order in which the PM can visit the day's stores with the least travel.
// Straight-line distances, computed in the browser; the PM's position (when they share it) never leaves the device.
import { distanceKm } from './map';

type Point = { lat: number; lng: number };

/** Google Maps directions take at most 9 stops between the start and the destination. */
export const MAX_ROUTE_STOPS = 10;

/**
 * Visits every stop once, starting from `start` when known: nearest neighbour, then 2-opt until nothing shortens the
 * path (a team has a handful of stores, so this finds the best order or very close to it). Without a start, the
 * best of every starting store is kept. `legs[i]` is the km to stop i from the previous point.
 */
export function planVisits<T extends Point>(stops: T[], start: Point | null = null): { stops: T[]; legs: number[]; km: number } {
  if (!stops.length) return { stops: [], legs: [], km: 0 };
  const length = (path: T[]) => path.reduce((sum, p, i) => sum + (i ? distanceKm(path[i - 1], p) : start ? distanceKm(start, p) : 0), 0);

  const nearestFrom = (first: T | null) => {
    const left = stops.filter((s) => s !== first);
    const path = first ? [first] : [];
    let at: Point | null = first ?? start;
    while (left.length) {
      const i = at ? left.reduce((best, s, k) => (distanceKm(at!, s) < distanceKm(at!, left[best]) ? k : best), 0) : 0;
      path.push(left[i]);
      at = left.splice(i, 1)[0];
    }
    return path;
  };
  const tries = start ? [nearestFrom(null)] : stops.map((s) => nearestFrom(s));
  let best = tries.reduce((a, b) => (length(b) < length(a) ? b : a));

  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const next = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        if (length(next) < length(best) - 1e-9) {
          best = next;
          improved = true;
        }
      }
    }
  }
  const legs = best.map((p, i) => (i ? distanceKm(best[i - 1], p) : start ? distanceKm(start, p) : 0));
  return { stops: best, legs, km: legs.reduce((a, b) => a + b, 0) };
}

/**
 * Google Maps directions through the stops, in order, from wherever the phone is (no origin: Google uses the current
 * position, so it is never sent by the app). Only the first `MAX_ROUTE_STOPS` stops fit in the link.
 */
export function routeLink(stops: Point[]) {
  const shown = stops.slice(0, MAX_ROUTE_STOPS);
  const at = (p: Point) => `${p.lat},${p.lng}`;
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', at(shown.at(-1)!));
  if (shown.length > 1) url.searchParams.set('waypoints', shown.slice(0, -1).map(at).join('|'));
  url.searchParams.set('travelmode', 'driving');
  return url.toString();
}
