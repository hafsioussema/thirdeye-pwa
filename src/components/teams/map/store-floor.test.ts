import { describe, expect, it } from 'vitest';
import type { MapStore } from '@/lib/teams/map';
import { inside } from '@/lib/teams/outline';
import type { TeamMember } from '@/lib/teams/schemas';
import { layout, standsOf, storePlan } from './store-floor';
import { storeShape } from './store-kit';

const pin = { lat: 36.8018, lng: 10.1834 };
const k = 111_320 * Math.cos((pin.lat * Math.PI) / 180);
/** A building `w` m east-west × `d` m north-south centred on the pin: the facade is the south wall. */
const box = (w: number, d: number): [number, number][] => {
  const [x, y] = [w / 2 / k, d / 2 / 111_320];
  return [[pin.lng - x, pin.lat - y], [pin.lng + x, pin.lat - y], [pin.lng + x, pin.lat + y], [pin.lng - x, pin.lat + y], [pin.lng - x, pin.lat - y]];
};
/** Local metres east and north of the pin. */
const local = ([lng, lat]: [number, number]) => ({ x: (lng - pin.lng) * k, y: (lat - pin.lat) * 111_320 });

const member = (id: string, place: string | null): TeamMember => ({
  id, status: 'active', startsAt: '2026-10-14', endsAt: '2026-10-20', storeName: 'Store', location: pin, footprint: null, place,
  promoter: { id: `p${id}`, name: `Promoter ${id}`, skills: [], isActive: true, phone: null },
});
const store = (footprint: [number, number][] | null, members: TeamMember[], places: (string | null)[] = members.map((m) => m.place)): MapStore => ({
  key: 'store', name: 'Store', ...pin, footprint, members, places, uncovered: false,
});

describe('standsOf', () => {
  it('groups places whatever their spelling, keeps empty stands, sorts aisles by number', () => {
    const stands = standsOf(store(null, [member('1', 'Aisle 7'), member('2', ' aisle 7')], ['Aisle 7', 'Aisle 10', 'Aisle 2', 'aisle 7']));
    expect(stands.map((s) => [s.place, s.members.length])).toEqual([['Aisle 2', 0], ['Aisle 7', 2], ['Aisle 10', 0]]);
  });

  it('shows "no place given" only while someone stands there', () => {
    expect(standsOf(store(null, [], [null])).length).toBe(0);
    expect(standsOf(store(null, [member('1', null)])).map((s) => s.key)).toEqual(['']);
  });
});

describe('layout', () => {
  const floor = storeShape({ key: 's', ...pin, footprint: box(80, 40) }).floor;
  const places = ['Entrance', 'Aisle 2', 'Aisle 3', 'Telecom corner', 'Fresh food aisle'].map((p) => ({ key: p.toLowerCase(), place: p }));
  const { shelves, spots } = layout(floor, places);
  const ring = floor.ring.map((p) => [p.x, p.y] as [number, number]);

  it('fills the building with shelf rows that run into the store', () => {
    expect(shelves.length).toBeGreaterThan(5);
    for (const s of shelves) expect(inside(ring, [s.c.x, s.c.y])).toBe(true);
  });

  it('puts the entrance stand by the door and aisles left to right as you walk in', () => {
    const entrance = spots.get('entrance')!;
    expect(Math.abs(entrance.x)).toBeLessThan(1); // facing the door (middle of the south wall)
    expect(entrance.y).toBeLessThan(-10); // near the front
    expect(spots.get('aisle 3')!.x).toBeGreaterThan(spots.get('aisle 2')!.x);
    expect(spots.get('telecom corner')!.y).toBeGreaterThan(10); // at the back
  });

  it('never leaves a stand outside the building, and never stacks two', () => {
    const all = [...spots.values()];
    for (const p of all) expect(inside(ring, [p.x, p.y])).toBe(true);
    for (const [i, p] of all.entries()) for (const q of all.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(2);
  });

  it('sends an aisle number past the last aisle further in, not onto another stand', () => {
    const small = storeShape({ key: 's', ...pin, footprint: box(25, 20) }).floor;
    const out = layout(small, [{ key: 'a2', place: 'Aisle 2' }, { key: 'a7', place: 'Aisle 7' }]);
    const [p, q] = [out.spots.get('a2')!, out.spots.get('a7')!];
    expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(3);
  });

  it('places stands inside an L-shaped building', () => {
    // 60 × 60 m with the north-east quarter missing.
    const [x, y] = [30 / k, 30 / 111_320];
    const l: [number, number][] = [[pin.lng - x, pin.lat - y], [pin.lng + x, pin.lat - y], [pin.lng + x, pin.lat], [pin.lng, pin.lat], [pin.lng, pin.lat + y], [pin.lng - x, pin.lat + y]];
    const shape = storeShape({ key: 's', ...pin, footprint: l }).floor;
    const lRing = shape.ring.map((p) => [p.x, p.y] as [number, number]);
    const out = layout(shape, [{ key: 'a', place: 'Telecom corner' }, { key: 'b', place: 'Beauty aisle' }, { key: 'c', place: 'Snacks' }]);
    for (const p of out.spots.values()) expect(inside(lRing, [p.x, p.y])).toBe(true);
    for (const s of out.shelves) expect(inside(lRing, [s.c.x, s.c.y])).toBe(true);
  });
});

describe('storePlan', () => {
  it('draws floor, walls, shelves, a coral block per staffed stand and a flat one per empty stand', () => {
    const plan = storePlan(store(box(40, 30), [member('1', 'Aisle 2')], ['Aisle 2', 'Entrance']), 'aisle 2');
    const parts = plan.features.map((f) => f.properties?.part);
    expect(parts.slice(0, 2)).toEqual(['floor', 'wall']);
    expect(parts).toContain('shelf');
    const stand = plan.features.find((f) => f.properties?.part === 'stand')!;
    expect(stand.properties).toMatchObject({ stand: 'aisle 2', selected: 1 });
    expect(plan.features.find((f) => f.properties?.part === 'empty')!.properties).toMatchObject({ stand: 'entrance', selected: 0 });
    expect(plan.stands.map((s) => s.place)).toEqual(['Aisle 2', 'Entrance']);
    const at = local(plan.stands[1].at);
    expect(at.y).toBeLessThan(0); // the entrance stand is in the front half
  });

  it('works without an outline, in the generic hypermarket', () => {
    const plan = storePlan(store(null, [member('1', 'Aisle 7'), member('2', 'Entrance')]), null);
    expect(plan.stands).toHaveLength(2);
    expect(plan.features.filter((f) => f.properties?.part === 'shelf').length).toBeGreaterThan(10);
  });
});
