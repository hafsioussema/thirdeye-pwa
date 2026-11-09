import { describe, expect, it } from 'vitest';
import { distanceKm, knownStores, nextDays, samePlace, storesOnDay } from './map';
import type { TeamMember } from './schemas';

const member = (id: string, over: Partial<TeamMember> = {}): TeamMember => ({
  id,
  status: 'active',
  startsAt: '2026-10-15',
  endsAt: '2026-10-20',
  storeName: 'Carrefour La Marsa',
  location: { lat: 36.8781, lng: 10.3247 },
  footprint: null,
  place: null,
  floorSpot: null,
  promoter: { id: `p${id}`, name: `P ${id}`, skills: [], isActive: true, phone: null },
  evaluation: null,
  ...over,
});

const tunisCity = { storeName: 'Géant Tunis City', location: { lat: 36.8431, lng: 10.1175 } };

describe('storesOnDay', () => {
  const team = [
    member('1'),
    member('2', { status: 'planned', startsAt: '2026-10-18', endsAt: '2026-10-22' }),
    member('3', tunisCity),
    member('4', tunisCity),
    member('5', { status: 'finished', startsAt: '2026-10-01', endsAt: '2026-10-10' }),
    member('6', { location: null, storeName: null, place: 'Somewhere' }),
    member('7', { status: 'cancelled' }),
  ];

  it('groups who works that day by store, busiest first', () => {
    const { stores, unpinned } = storesOnDay(team, '2026-10-16');
    expect(stores.map((s) => [s.name, s.members.map((m) => m.id)])).toEqual([
      ['Géant Tunis City', ['3', '4']],
      ['Carrefour La Marsa', ['1']],
    ]);
    expect(unpinned.map((m) => m.id)).toEqual(['6']);
  });

  it('follows the chosen day', () => {
    expect(storesOnDay(team, '2026-10-19').stores.find((s) => s.name === 'Carrefour La Marsa')?.members.map((m) => m.id)).toEqual(['1', '2']);
    expect(storesOnDay(team, '2026-10-23').stores).toEqual([]);
  });

  it('keeps two stores with the same name but different pins apart', () => {
    const { stores } = storesOnDay([member('1'), member('2', { location: { lat: 36.9, lng: 10.3 } })], '2026-10-16');
    expect(stores).toHaveLength(2);
  });
});

describe('storesOnDay: stores that need cover', () => {
  const marsa = (id: string, startsAt: string, endsAt: string, over: Partial<TeamMember> = {}) => member(id, { startsAt, endsAt, ...over });

  it('lists a gap between two periods first, with nobody', () => {
    const team = [marsa('1', '2026-10-15', '2026-10-18'), marsa('2', '2026-10-21', '2026-10-25', { status: 'planned' }), member('3', tunisCity)];
    const { stores } = storesOnDay(team, '2026-10-19');
    expect(stores.map((s) => [s.name, s.uncovered, s.members.length])).toEqual([
      ['Carrefour La Marsa', true, 0],
      ['Géant Tunis City', false, 1],
    ]);
    expect(storesOnDay(team, '2026-10-16').stores.map((s) => [s.name, s.uncovered])).toEqual([
      ['Carrefour La Marsa', false],
      ['Géant Tunis City', false],
    ]);
  });

  it('is not a gap before a campaign starts, after it ends, or when the next period was cancelled', () => {
    const team = [marsa('1', '2026-10-15', '2026-10-18'), marsa('2', '2026-10-21', '2026-10-25', { status: 'cancelled' })];
    expect(storesOnDay(team, '2026-10-19').stores).toEqual([]);
    expect(storesOnDay([marsa('1', '2026-10-21', '2026-10-25', { status: 'planned' })], '2026-10-19').stores).toEqual([]);
  });

  it('needs cover when only deactivated accounts work there', () => {
    const off = (id: string) => ({ id: `p${id}`, name: `P ${id}`, skills: [], isActive: false, phone: null });
    const { stores } = storesOnDay([member('1', { promoter: off('1') }), member('2', tunisCity)], '2026-10-16');
    expect(stores.map((s) => [s.name, s.uncovered, s.members.length])).toEqual([
      ['Carrefour La Marsa', true, 1],
      ['Géant Tunis City', false, 1],
    ]);
  });
});

describe('distanceKm', () => {
  it('measures straight lines on the ground', () => {
    expect(distanceKm({ lat: 36.8, lng: 10.1 }, { lat: 36.8, lng: 10.1 })).toBe(0);
    expect(distanceKm({ lat: 36.9004, lng: 10.1232 }, { lat: 36.8897, lng: 10.3213 })).toBeCloseTo(17.7, 0);
  });
});

describe('nextDays', () => {
  it('lists consecutive days across a month end', () => {
    expect(nextDays('2026-10-30', 4)).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  });
});

describe('storesOnDay with the shared catalog', () => {
  const entry = (name: string, location: { lat: number; lng: number }, id: string) => ({
    id, key: `${name.toLowerCase()}|${location.lat.toFixed(5)}|${location.lng.toFixed(5)}`, name, location, footprint: null, address: null, mine: false, stands: [], scan: null,
  });

  it('adds catalog stores nobody works at after the team stores, and links the ones the team works at', () => {
    const team = [member('1')];
    const catalog = [entry('Carrefour La Marsa', { lat: 36.8781, lng: 10.3247 }, 'c1'), entry('Aziza Ariana', { lat: 36.86, lng: 10.19 }, 'c2'), entry('Azur City', { lat: 36.75, lng: 10.22 }, 'c3')];
    const { stores } = storesOnDay(team, '2026-10-16', catalog);
    expect(stores.map((s) => [s.name, s.members.length, s.catalog?.id])).toEqual([
      ['Carrefour La Marsa', 1, 'c1'],
      ['Azur City', 0, 'c3'],
      ['Aziza Ariana', 0, 'c2'],
    ].sort((a, b) => (a[1] !== b[1] ? Number(b[1]) - Number(a[1]) : String(a[0]).localeCompare(String(b[0])))));
    expect(stores.filter((s) => s.uncovered)).toEqual([]); // a store nobody works at is not a gap
  });
});

describe('knownStores', () => {
  it('lists catalog and team stores once, with their stands once each', () => {
    const loc = { lat: 36.889746, lng: 10.321257 };
    const cat = { id: 'c1', key: `monoprix|${loc.lat.toFixed(5)}|${loc.lng.toFixed(5)}`, name: 'Monoprix', location: loc, footprint: null, address: null, mine: true, scan: null,
      stands: [{ id: 's1', key: 'ooredoo', name: 'Ooredoo', template: 'telecom' as const, tagline: null, primary: '#E30613', accent: '#FFFFFF', logoUrl: null, spot: null }] };
    const m = (id: string, store: string, place: string | null, status: 'active' | 'planned' | 'cancelled' = 'active', at = loc) =>
      ({ id, status, startsAt: '2026-10-19', endsAt: '2026-10-20', storeName: store, location: at, footprint: null, place, floorSpot: null, promoter: { id: `p${id}`, name: 'P', skills: [], isActive: true, phone: null }, evaluation: null });
    const list = knownStores([m('1', 'Monoprix', 'ooredoo'), m('2', 'Monoprix', 'Aisle 7'), m('3', 'Monoprix', 'Old', 'cancelled'), m('4', 'Carrefour', null, 'planned', { lat: 36.8, lng: 10.2 })], [cat]);
    expect(list.map((s) => [s.name, s.stands])).toEqual([['Carrefour', []], ['Monoprix', ['Ooredoo', 'Aisle 7']]]);
  });
});

describe('samePlace', () => {
  const at = (lat: number, lng: number, footprint: [number, number][] | null = null) => ({ location: { lat, lng }, footprint });
  // A big hypermarket: about 330 m by 270 m around (36.9, 10.123).
  const building: [number, number][] = [[10.1215, 36.8985], [10.1245, 36.8985], [10.1245, 36.9015], [10.1215, 36.9015], [10.1215, 36.8985]];

  it('is the same store when a pin is inside the other one\'s building, however far from its pin', () => {
    expect(samePlace(at(36.9, 10.123, building), at(36.9012, 10.124))).toBe(true); // about 130 m away, same building
    expect(samePlace(at(36.9012, 10.124), at(36.9, 10.123, building))).toBe(true);
    expect(samePlace(at(36.9, 10.123, building), at(36.903, 10.123))).toBe(false); // the next block
  });

  it('is the same store when two pins are within 30 m, with or without a building', () => {
    expect(samePlace(at(36.9, 10.123), at(36.90018, 10.123))).toBe(true); // about 20 m
    expect(samePlace(at(36.9, 10.123), at(36.90036, 10.123))).toBe(false); // about 40 m
  });
});

describe('reported absences', () => {
  it('make a gap on that day, wherever the period stands', () => {
    const only = [member('1', { startsAt: '2026-10-15', endsAt: '2026-10-20', absentDays: ['2026-10-17'] })];
    const day = storesOnDay(only, '2026-10-17').stores[0];
    expect(day).toMatchObject({ name: 'Carrefour La Marsa', uncovered: true, members: [] });
    expect(storesOnDay(only, '2026-10-18').stores[0]).toMatchObject({ uncovered: false });
  });
});

describe('storesOnDay: days off of a mission', () => {
  const mf = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
  it('a weekend all missions take off is not a gap; a work day with nobody is', () => {
    // Monday 12 to Friday 16 October, then Monday 19 to Friday 23, both Monday to Friday.
    const team = [member('1', { startsAt: '2026-10-12', endsAt: '2026-10-16', workDays: mf }), member('2', { startsAt: '2026-10-19', endsAt: '2026-10-23', workDays: mf, status: 'planned' })];
    expect(storesOnDay(team, '2026-10-17').stores).toEqual([]); // Saturday
    // A mission spanning the weekend does not work on it either.
    const long = [member('3', { startsAt: '2026-10-12', endsAt: '2026-10-23', workDays: mf })];
    expect(storesOnDay(long, '2026-10-17').stores).toEqual([]);
    expect(storesOnDay(long, '2026-10-16').stores[0].members.map((m) => m.id)).toEqual(['3']);
    // Someone else works Saturdays there: the store opens that day, so nobody on it is a gap.
    const withSaturday = [...team, member('4', { startsAt: '2026-10-10', endsAt: '2026-10-10', workDays: ['saturday'], status: 'finished' })];
    expect(storesOnDay(withSaturday, '2026-10-17').stores.map((s) => s.uncovered)).toEqual([true]);
  });
});
