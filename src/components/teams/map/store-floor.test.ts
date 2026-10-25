import { describe, expect, it } from 'vitest';
import type { MapStore } from '@/lib/teams/map';
import { inside } from '@/lib/teams/outline';
import type { TeamMember } from '@/lib/teams/schemas';
import { layout, placementAt, spotAt, standsOf, storePlan } from './store-floor';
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
  id, status: 'active', startsAt: '2026-10-14', endsAt: '2026-10-20', storeName: 'Store', location: pin, footprint: null, place, floorSpot: null,
  promoter: { id: `p${id}`, name: `Promoter ${id}`, skills: [], isActive: true, phone: null },
  evaluation: null,
});
const store = (footprint: [number, number][] | null, members: TeamMember[], places: (string | null)[] = members.map((m) => m.place)): MapStore => ({
  key: 'store', name: 'Store', ...pin, footprint, members, places: places.map((place, i) => ({ id: `a${i}`, place, spot: null })), uncovered: false,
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
  it('adds the template stands and puts the promoters whose place has their name on them', () => {
    const config = (name: string, spot: { x: number; y: number } | null) => ({
      id: name, key: name.toLowerCase(), name, template: 'telecom' as const, tagline: null, primary: '#E30613', accent: '#FFFFFF', logoUrl: null, spot,
    });
    const placed = { ...member('1', ' ooredoo'), floorSpot: { x: 0.9, y: 0.9 } };
    const s = { ...store(null, [placed], ['ooredoo']), catalog: { id: 'c', mine: true, scan: null, stands: [config('Ooredoo', { x: 0.2, y: 0.3 }), config('Danone', null)] } };
    const stands = standsOf(s);
    expect(stands.map((x) => [x.place, x.members.length, x.config?.id ?? null])).toEqual([['Danone', 0, 'Danone'], ['Ooredoo', 1, 'Ooredoo']]);
    // The template stand keeps its own spot (not the assignment's), and still knows an assignment.
    expect(stands[1]).toMatchObject({ spot: { x: 0.2, y: 0.3 }, id: 'a0' });
    expect(stands[0]).toMatchObject({ spot: null, id: '' });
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
    expect(Math.abs(entrance.x)).toBeGreaterThan(1.8); // beside the way in, which stays free
    expect(Math.abs(entrance.x)).toBeLessThan(8);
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

describe('stands placed by the PM (S4-7)', () => {
  const footprint = box(40, 30);
  const floor = storeShape({ key: 's', ...pin, footprint }).floor;

  it('turns a tap inside the building into a spot, and refuses one outside', () => {
    // 10 m right of the middle of the shop front and 6 m in (the facade is the south wall, 15 m south of the pin).
    const tap: [number, number] = [pin.lng + 10 / k, pin.lat - 9 / 111_320];
    const spot = spotAt({ key: 's', ...pin, footprint }, tap)!;
    expect(spot.x).toBeCloseTo(0.75, 2);
    expect(spot.y).toBeCloseTo(0.2, 2);
    expect(spotAt({ key: 's', ...pin, footprint }, [pin.lng + 30 / k, pin.lat])).toBeNull();
  });

  it('puts a placed stand exactly at its spot and keeps the others clear of it', () => {
    const { spots } = layout(floor, [{ key: 'e', place: 'Entrance' }, { key: 'p', place: 'Promo', spot: { x: 0.5, y: 0.1 } }]);
    const placed = spots.get('p')!;
    expect(placed.x).toBeCloseTo(0, 6); // middle across
    expect(placed.y).toBeCloseTo(-15 + 3, 6); // 10 % of 30 m in from the front
    const auto = spots.get('e')!;
    expect(Math.hypot(auto.x - placed.x, auto.y - placed.y)).toBeGreaterThanOrEqual(3);
  });

  it('takes the spot from any assignment of the stand and keeps an id to move it', () => {
    const m = { ...member('1', 'Aisle 2'), floorSpot: { x: 0.2, y: 0.8 } };
    const [stand] = standsOf(store(footprint, [m], []));
    expect(stand).toMatchObject({ id: '1', spot: { x: 0.2, y: 0.8 } });
    const plan = storePlan(store(footprint, [m], []), null);
    const at = local(plan.stands[0].at);
    expect(at.x).toBeCloseTo(-20 + 0.2 * 40, 1);
    expect(at.y).toBeCloseTo(-15 + 0.8 * 30, 1);
  });
});

describe('placementAt', () => {
  const footprint = box(40, 30);
  const s = store(footprint, [member('1', 'Aisle 2'), member('2', 'Telecom corner')]);
  const plan = storePlan(s, null);
  const toLngLat = (x: number, y: number): [number, number] => [pin.lng + x / k, pin.lat + y / 111_320];

  it('keeps a free spot and moves a stand off another one, out of the doorway and inside the walls', () => {
    const free = placementAt(s, 'aisle 2', toLngLat(-8, 0))!;
    expect(free.problem).toBeNull();
    const onOther = placementAt(s, 'aisle 2', plan.stands.find((x) => x.key === 'telecom corner')!.at)!;
    expect(onOther.problem).toMatchObject({ reason: 'stand', near: 'Telecom corner' });
    const door = placementAt(s, 'aisle 2', toLngLat(0, -14))!; // just inside the front wall, at the door
    expect(door.problem?.reason).toMatch(/entrance|outside/);
    const outside = placementAt(s, 'aisle 2', toLngLat(0, 40))!;
    expect(outside.problem?.reason).toBe('outside');
    for (const p of [onOther, door, outside]) expect(planRoomOk(p.spot)).toBe(true);
  });

  /** The moved spot is itself fine (placing it again keeps it). */
  const planRoomOk = (spot: { x: number; y: number }) => {
    const sp = store(footprint, [{ ...member('1', 'Aisle 2'), floorSpot: spot }, member('2', 'Telecom corner')]);
    const at = storePlan(sp, null).stands.find((x) => x.key === 'aisle 2')!.at;
    return placementAt(sp, 'aisle 2', at)?.problem === null;
  };
});
