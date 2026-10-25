import { describe, expect, it } from 'vitest';
import type { MapStore } from '@/lib/teams/map';
import { inside } from '@/lib/teams/outline';
import type { TeamMember } from '@/lib/teams/schemas';
import { floorFrame } from '../store-floor';
import { buildInterior, departmentOf, STAND_CLEAR } from './interior';
import { findPath, isFree, lineFree, pathLength, promoterAt, roundOrder, standStop, walkGrid } from './nav';

const pin = { lat: 36.8018, lng: 10.1834 };
const k = 111_320 * Math.cos((pin.lat * Math.PI) / 180);
/** A building `w` m east-west × `d` m north-south centred on the pin: the facade is the south wall. */
const box = (w: number, d: number): [number, number][] => {
  const [x, y] = [w / 2 / k, d / 2 / 111_320];
  return [[pin.lng - x, pin.lat - y], [pin.lng + x, pin.lat - y], [pin.lng + x, pin.lat + y], [pin.lng - x, pin.lat + y], [pin.lng - x, pin.lat - y]];
};
const member = (id: string, place: string): TeamMember => ({
  id, status: 'active', startsAt: '2026-10-14', endsAt: '2026-10-20', storeName: 'Store', location: pin, footprint: null, place, floorSpot: null,
  promoter: { id: `p${id}`, name: `Promoter ${id}`, skills: [], isActive: true, phone: null },
  evaluation: null,
});
const store = (footprint: [number, number][], places: string[]): MapStore => ({
  key: 'store', name: 'Store', ...pin, footprint, uncovered: false,
  members: places.map((p, i) => member(String(i), p)),
  places: places.map((place, i) => ({ id: String(i), place, spot: null })),
});

describe('buildInterior', () => {
  const interior = buildInterior(floorFrame(store(box(80, 60), ['Entrance', 'Aisle 3', 'Telecom corner', 'Snacks'])));
  const ring = interior.outline.map((p) => [p.a, p.b] as [number, number]);

  it('fills the building with real-size gondolas, fridges at the back and checkouts at the front', () => {
    expect(interior.gondolas.length).toBeGreaterThan(20);
    for (const g of interior.gondolas) {
      expect(g.w).toBeCloseTo(1.3, 6);
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) expect(inside(ring, [g.a + (i * g.w) / 2, g.b + (j * g.d) / 2])).toBe(true);
    }
    expect(interior.fridges.length).toBeGreaterThan(10);
    expect(interior.fridges.every((f) => f.b > 20)).toBe(true); // back of the 60 m deep store
    expect(interior.checkouts.length).toBeGreaterThan(4);
    expect(interior.checkouts.every((c) => Math.abs(c.a) >= 4)).toBe(true); // a corridor in front of the entrance
    expect(interior.signs.length).toBeGreaterThan(3);
    expect(interior.lights.length).toBeGreaterThan(50);
  });

  it('leaves room around every stand and turns each stand towards the entrance', () => {
    for (const s of interior.stands) {
      for (const g of interior.gondolas) {
        const apart = Math.abs(s.a - g.a) > g.w / 2 + STAND_CLEAR - 1e-6 || Math.abs(s.b - g.b) > g.d / 2 + STAND_CLEAR - 1e-6;
        expect(apart).toBe(true);
      }
      expect(Math.hypot(s.face.a, s.face.b)).toBeCloseTo(1, 6);
    }
    const corner = interior.stands.find((s) => s.place === 'Telecom corner')!;
    expect(corner.face.b).toBeLessThan(0); // at the back, it faces the front
  });

  it('keeps the plan positions of the stands', () => {
    const frame = floorFrame(store(box(80, 60), ['Entrance', 'Aisle 3', 'Telecom corner', 'Snacks']));
    expect(interior.stands.map((s) => [s.a, s.b])).toEqual(frame.stands.map((s) => [s.a, s.b]));
  });
});

describe('stands in a small store', () => {
  it('pushes stands placed from their name apart so each has room, and keeps a placed stand exactly', () => {
    const tiny = store(box(25, 20), ['Aisle 2', 'Aisle 7', 'Entrance']);
    tiny.places[2].spot = { x: 0.5, y: 0.2 };
    const frame = floorFrame(tiny);
    const interior = buildInterior(frame);
    for (const [i, p] of interior.stands.entries()) {
      for (const q of interior.stands.slice(i + 1)) expect(Math.hypot(p.a - q.a, p.b - q.b)).toBeGreaterThan(3.5);
    }
    const placed = interior.stands.find((s) => s.place === 'Entrance')!;
    const planned = frame.stands.find((s) => s.place === 'Entrance')!;
    expect([placed.a, placed.b]).toEqual([planned.a, planned.b]);
  });
});

describe('walking', () => {
  const interior = buildInterior(floorFrame(store(box(60, 40), ['Entrance', 'Aisle 2', 'Telecom corner'])));
  const grid = walkGrid(interior);

  it('starts free at the entrance and can reach every stand', () => {
    const from = interior.entrance;
    for (const s of interior.stands) {
      const stop = standStop(grid, s);
      expect(isFree(grid, stop.at)).toBe(true);
      const path = findPath(grid, from, stop.at);
      expect(path).not.toBeNull();
      // Every leg of the walk is clear of shelves and counters.
      for (let i = 1; i < path!.length; i++) expect(lineFree(grid, path![i - 1], path![i])).toBe(true);
      expect(pathLength(path!)).toBeGreaterThanOrEqual(Math.hypot(stop.at.a - path![0].a, stop.at.b - path![0].b) - 1e-6);
    }
  });

  it('walks around a gondola, never through it', () => {
    const g = interior.gondolas[Math.floor(interior.gondolas.length / 2)];
    const left = { a: g.a - 2, b: g.b };
    const right = { a: g.a + 2, b: g.b };
    expect(lineFree(grid, left, right)).toBe(false);
    const path = findPath(grid, left, right)!;
    expect(pathLength(path)).toBeGreaterThan(4 + 1);
  });

  it('stops in front of a stand and looks at its promoter behind the counter', () => {
    const s = interior.stands.find((x) => x.place === 'Telecom corner')!;
    const { at, look } = standStop(grid, s);
    expect(look).toEqual(promoterAt(s));
    // The counter is between the camera and the promoter.
    const toStand = Math.hypot(at.a - s.a, at.b - s.b);
    const toPromoter = Math.hypot(at.a - look.a, at.b - look.b);
    expect(toPromoter).toBeGreaterThan(toStand);
  });

  it('orders the round so it walks least', () => {
    const order = roundOrder({ a: 0, b: 0 }, [{ a: 30, b: 0 }, { a: 10, b: 0 }, { a: 20, b: 0 }]);
    expect(order).toEqual([1, 2, 0]);
  });
});

describe('departments', () => {
  it('reads the department a stand is named after, in English or French', () => {
    expect(departmentOf('Beauty aisle')).toBe('beauty');
    expect(departmentOf('Telecom corner')).toBe('telecom');
    expect(departmentOf('Rayon fruits et légumes')).toBe('fresh');
    expect(departmentOf('Aisle 7')).toBeNull();
  });

  it('puts the department of a stand on the rows next to it, and only once', () => {
    const interior = buildInterior(floorFrame(store(box(80, 60), ['Telecom corner', 'Beauty aisle'])));
    for (const name of ['Telecom corner', 'Beauty aisle']) {
      const s = interior.stands.find((x) => x.place === name)!;
      const nearest = interior.gondolas.reduce((best, g) => (Math.abs(g.a - s.a) < Math.abs(best.a - s.a) ? g : best));
      expect(nearest.dept).toBe(departmentOf(name));
    }
    const telecomRows = new Set(interior.gondolas.filter((g) => g.dept === 'telecom').map((g) => g.a));
    expect(telecomRows.size).toBeLessThanOrEqual(2); // one pair of rows
  });
});
