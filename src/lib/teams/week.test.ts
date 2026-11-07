import { describe, expect, it } from 'vitest';
import type { TeamMember } from './schemas';
import { shiftWeek, weekDays, weekPlan, weekRows, weekStartOf } from './week';

const marsa = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 } };
const member = (id: string, over: Partial<TeamMember> = {}): TeamMember => ({
  id,
  status: 'active',
  startsAt: '2026-11-02',
  endsAt: '2026-11-04',
  ...marsa,
  footprint: null,
  place: null,
  floorSpot: null,
  promoter: { id: `p${id}`, name: `P ${id}`, skills: [], isActive: true, phone: null },
  evaluation: null,
  ...over,
});

describe('week days', () => {
  it('starts on Monday', () => {
    expect(weekStartOf('2026-11-03')).toBe('2026-11-02'); // Tuesday
    expect(weekStartOf('2026-11-08')).toBe('2026-11-02'); // Sunday
    expect(weekStartOf('2026-11-02')).toBe('2026-11-02');
    expect(weekDays('2026-11-02')).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
    expect(shiftWeek('2026-11-02', -1)).toBe('2026-10-26');
  });
});

describe('weekPlan', () => {
  const team = [
    member('1', { status: 'finished', startsAt: '2026-10-28', endsAt: '2026-11-02' }),
    member('2'),
    // Nobody at La Marsa on Thursday 5 and Friday 6, someone again from Saturday 7: a gap.
    member('3', { status: 'planned', startsAt: '2026-11-07', endsAt: '2026-11-10' }),
    member('4', { status: 'cancelled', startsAt: '2026-11-05', endsAt: '2026-11-06' }),
  ];
  const plan = weekPlan(team, '2026-11-02', '2026-11-03');

  it('lists who works each day, past days and finished assignments included, never cancelled ones', () => {
    expect(plan.map((d) => d.members.map((m) => m.id))).toEqual([['1', '2'], ['2'], ['2'], [], [], ['3'], ['3']]);
  });

  it('flags gaps from today on only', () => {
    expect(plan.map((d) => d.needsCover)).toEqual([[], [], [], [marsa.storeName], [marsa.storeName], [], []]);
  });

  it('builds one row per promoter with a cell per day', () => {
    const rows = weekRows(plan);
    expect(rows.map((r) => [r.promoter.id, r.cells.map((c) => c?.id ?? null)])).toEqual([
      ['p1', ['1', null, null, null, null, null, null]],
      ['p2', ['2', '2', '2', null, null, null, null]],
      ['p3', [null, null, null, null, null, '3', '3']],
    ]);
  });
});

describe('week planner: days off', () => {
  it('a Monday to Friday mission is not on the planner at the weekend', () => {
    const plan = weekPlan([member('1', { startsAt: '2026-11-02', endsAt: '2026-11-13', workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] })], '2026-11-02', '2026-11-02');
    expect(plan.map((d) => d.members.length)).toEqual([1, 1, 1, 1, 1, 0, 0]);
  });
});
