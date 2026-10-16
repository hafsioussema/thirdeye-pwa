import { describe, expect, it } from 'vitest';
import { nextDays, storesOnDay } from './map';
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
  promoter: { id: `p${id}`, name: `P ${id}`, skills: [], isActive: true, phone: null },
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

describe('nextDays', () => {
  it('lists consecutive days across a month end', () => {
    expect(nextDays('2026-10-30', 4)).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  });
});
