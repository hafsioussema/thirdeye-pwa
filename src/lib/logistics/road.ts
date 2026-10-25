import { env } from '../env';
import { haversineKm, type LatLng } from './route-plan';

/**
 * Routes along the roads (OSRM, OpenStreetMap data, no key), for the live map and the driver's guidance. The only place
 * that calls OSRM. Without it (OSRM_URL empty, slow or down) the answer is a straight line, its straight-line length and
 * no turn-by-turn steps, so the pages keep working.
 */

export type RoadStep = { type: string; modifier: string | null; exit: number | null; name: string; distanceM: number; location: LatLng };
export type Road = { coordinates: [number, number][]; distanceM: number; durationS: number; steps: RoadStep[]; byRoad: boolean };

const CITY_MS = 35 / 3.6; // the straight-line fallback drives at city speed (route-plan.ts)

export function straightRoad(points: LatLng[]): Road {
  const distanceM = Math.round(points.slice(1).reduce((m, p, i) => m + haversineKm(points[i], p) * 1000, 0));
  return { coordinates: points.map((p) => [p.lng, p.lat]), distanceM, durationS: Math.round(distanceM / CITY_MS), steps: [], byRoad: false };
}

// ponytail: per-instance memory cache (a serverless instance lives minutes); a shared cache if OSRM starts to limit us.
const cache = new Map<string, { at: number; road: Road }>();
const CACHE_MS = 10 * 60_000;

type OsrmStep = { distance: number; name?: string; maneuver: { type: string; modifier?: string; exit?: number; location: [number, number] } };
type OsrmAnswer = { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: OsrmStep[] }[] }[] };

export async function roadRoute(points: LatLng[]): Promise<Road> {
  if (points.length < 2) return straightRoad(points);
  const base = env().osrmUrl;
  if (!base) return straightRoad(points);
  // Rounded to ~10 m so a driver standing still hits the cache.
  const key = points.map((p) => `${p.lng.toFixed(4)},${p.lat.toFixed(4)}`).join(';');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.road;
  try {
    const res = await fetch(`${base}/route/v1/driving/${key}?overview=full&geometries=geojson&steps=true`, {
      headers: { 'user-agent': 'ThirdEye logistics (student project)' },
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json()) as OsrmAnswer;
    const r = body.routes?.[0];
    if (!res.ok || body.code !== 'Ok' || !r) return straightRoad(points);
    const road: Road = {
      coordinates: r.geometry.coordinates,
      distanceM: Math.round(r.distance),
      durationS: Math.round(r.duration),
      steps: r.legs.flatMap((leg) => leg.steps).map((s) => ({
        type: s.maneuver.type, modifier: s.maneuver.modifier ?? null, exit: s.maneuver.exit ?? null, name: s.name ?? '',
        distanceM: Math.round(s.distance), location: { lng: s.maneuver.location[0], lat: s.maneuver.location[1] },
      })),
      byRoad: true,
    };
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), road });
    return road;
  } catch {
    return straightRoad(points);
  }
}
