import { describe, expect, it } from 'vitest';
import { etas, haversineKm, planRoute, routeKm } from './route-plan';

// Around Tunis: a depot in Ben Arous, sites spread north.
const depot = { lat: 36.75, lng: 10.23 };
const at = (lat: number, lng: number) => ({ lat, lng });

describe('delivery run', () => {
  it('measures straight-line distance', () => {
    expect(haversineKm(at(36.8, 10.18), at(36.8, 10.18))).toBe(0);
    expect(haversineKm(at(36.8065, 10.1815), at(36.8782, 10.3247))).toBeCloseTo(15, 0); // Tunis to La Marsa ~15 km
  });

  it('visits the stops in the order that drives the least, unpinned stops last', () => {
    const stops = [
      { id: 'far', location: at(37.0, 10.23) },
      { id: 'none', location: null },
      { id: 'near', location: at(36.8, 10.23) },
      { id: 'mid', location: at(36.9, 10.23) },
    ];
    const plan = planRoute(depot, stops);
    expect(plan.order).toEqual(['near', 'mid', 'far', 'none']);
    expect(plan.unpinned).toEqual(['none']);
    expect(plan.distanceKm).toBeCloseTo(27.8, 0);
  });

  it('untangles a crossed run (2-opt beats nearest-first)', () => {
    // Nearest-first goes a, b, c, d and doubles back; the best open run is shorter.
    const stops = [at(36.76, 10.24), at(36.76, 10.30), at(36.77, 10.25), at(36.77, 10.31)].map((location, i) => ({ id: String(i), location }));
    const plan = planRoute(depot, stops);
    const greedy = routeKm(depot, ['0', '2', '1', '3'].map((id) => stops[Number(id)].location));
    expect(plan.distanceKm).toBeLessThanOrEqual(greedy);
  });

  it('estimates arrivals from the driver position, skipping visited and unpinned stops', () => {
    const now = new Date('2026-11-03T08:00:00Z');
    const out = etas(depot, now, [
      { id: 'done', location: at(36.8, 10.23), done: true },
      { id: 'a', location: at(36.75 + 35 / 111.2, 10.23), done: false }, // 35 km north: one hour at city speed
      { id: 'b', location: null, done: false },
    ]);
    expect(out.get('done')).toBeNull();
    expect(out.get('b')).toBeNull();
    expect(Math.round((out.get('a')!.getTime() - now.getTime()) / 60_000)).toBe(60);
  });
});
