import { describe, expect, it } from 'vitest';
import { addDays, dayString, isRealDay, overlaps, statusOf, toDay, today } from './days';

const d = toDay;

describe('days', () => {
  it('round-trips a day and rejects impossible dates', () => {
    expect(dayString(d('2026-10-15'))).toBe('2026-10-15');
    expect(isRealDay('2026-10-15')).toBe(true);
    expect(isRealDay('2026-02-30')).toBe(false);
    expect(isRealDay('15/10/2026')).toBe(false);
  });

  it('uses the UTC day for today', () => {
    expect(dayString(today(new Date('2026-10-15T23:30:00Z')))).toBe('2026-10-15');
    expect(dayString(addDays(d('2026-10-31'), 1))).toBe('2026-11-01');
  });

  it('derives the status from the dates and the manual outcomes', () => {
    const a = { startsAt: d('2026-10-20'), endsAt: d('2026-10-24') };
    expect(statusOf(a, d('2026-10-19'))).toBe('planned');
    expect(statusOf(a, d('2026-10-20'))).toBe('active');
    expect(statusOf(a, d('2026-10-24'))).toBe('active');
    expect(statusOf(a, d('2026-10-25'))).toBe('finished');
    expect(statusOf({ ...a, endedAt: new Date() }, d('2026-10-21'))).toBe('ended');
    expect(statusOf({ ...a, cancelledAt: new Date() }, d('2026-10-19'))).toBe('cancelled');
  });

  it('treats ranges as inclusive days', () => {
    const a = { startsAt: d('2026-10-20'), endsAt: d('2026-10-24') };
    expect(overlaps(a, { startsAt: d('2026-10-24'), endsAt: d('2026-10-30') })).toBe(true); // shared last day
    expect(overlaps(a, { startsAt: d('2026-10-25'), endsAt: d('2026-10-30') })).toBe(false);
    expect(overlaps(a, { startsAt: d('2026-10-10'), endsAt: d('2026-10-19') })).toBe(false);
    expect(overlaps(a, { startsAt: d('2026-10-21'), endsAt: d('2026-10-22') })).toBe(true); // inside
  });
});
