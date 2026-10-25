import { describe, expect, it } from 'vitest';
import { gapAround, rankCandidates, shiftDay } from './cover';
import { storeKey } from './map';
import type { TeamMember } from './schemas';

const member = (id: string, promoterId: string, over: Partial<TeamMember> = {}): TeamMember => ({
  id,
  status: 'planned',
  startsAt: '2026-10-15',
  endsAt: '2026-10-18',
  storeName: 'Monoprix La Marsa',
  location: { lat: 36.8897, lng: 10.3213 },
  footprint: null,
  place: null,
  floorSpot: null,
  promoter: { id: promoterId, name: `Promoter ${promoterId}`, skills: [], isActive: true, phone: null },
  evaluation: null,
  ...over,
});
const tunisCity = { storeName: 'Géant Tunis City', location: { lat: 36.9004, lng: 10.1232 } };
const mgMaxi = { storeName: 'MG Maxi', location: { lat: 36.8708, lng: 10.3085 } };

describe('shiftDay', () => {
  it('moves across month ends', () => {
    expect(shiftDay('2026-10-31', 1)).toBe('2026-11-01');
    expect(shiftDay('2026-11-01', -1)).toBe('2026-10-31');
  });
});

describe('gapAround', () => {
  const team = [member('1', 'a'), member('2', 'b', { startsAt: '2026-10-22', endsAt: '2026-10-25' }), member('3', 'c', { ...tunisCity, startsAt: '2026-10-19', endsAt: '2026-10-21' })];
  const key = storeKey(team[0])!;

  it('runs from the day after the last period to the day before the next one', () => {
    expect(gapAround(team, key, '2026-10-20', '2026-10-16')).toEqual({ from: '2026-10-19', to: '2026-10-21' });
  });

  it('never starts before today and ignores cancelled periods and other stores', () => {
    expect(gapAround(team, key, '2026-10-20', '2026-10-20')).toEqual({ from: '2026-10-20', to: '2026-10-21' });
    const cancelled = [...team, member('4', 'd', { status: 'cancelled', startsAt: '2026-10-21', endsAt: '2026-10-21' })];
    expect(gapAround(cancelled, key, '2026-10-20', '2026-10-16').to).toBe('2026-10-21');
  });
});

describe('rankCandidates', () => {
  const target = { lat: 36.8897, lng: 10.3213 }; // La Marsa
  const free = [
    { id: 'z', name: 'Zied Outside', skills: [] },
    { id: 'c', name: 'Cyrine City', skills: ['Tasting'] },
    { id: 'a', name: 'Amel Outside', skills: [] },
    { id: 'm', name: 'Mourad Maxi', skills: [] },
  ];
  const team = [
    member('1', 'c', { ...tunisCity, startsAt: '2026-10-21', endsAt: '2026-10-25' }),
    member('2', 'm', { ...tunisCity, startsAt: '2026-10-01', endsAt: '2026-10-05', status: 'finished' }),
    member('3', 'm', { ...mgMaxi, startsAt: '2026-10-15', endsAt: '2026-10-18', status: 'active' }),
  ];

  it('puts promoters working nearby around that day first, then the rest by name', () => {
    const ranked = rankCandidates(free, team, target, '2026-10-20');
    expect(ranked.map((c) => c.id)).toEqual(['m', 'c', 'a', 'z']);
    expect(ranked[0].from?.name).toBe('MG Maxi'); // closer in time than their Tunis City period
    expect(ranked[0].km).toBeCloseTo(2.2, 0);
    expect(ranked[1].km).toBeCloseTo(17.7, 0);
    expect(ranked[2]).toMatchObject({ km: null, from: null });
  });
});
