import { describe, expect, it } from 'vitest';
import { dayString, freeRanges, toDay } from './days';

const range = (a: string, b: string) => ({ startsAt: toDay(a), endsAt: toDay(b) });
const show = (rs: { startsAt: Date; endsAt: Date }[]) => rs.map((r) => `${dayString(r.startsAt)}..${dayString(r.endsAt)}`);
const now = toDay('2026-10-20');

describe('freeRanges', () => {
  it('is the whole period when nothing clashes', () => {
    expect(show(freeRanges(toDay('2026-10-23'), toDay('2026-10-29'), [], now))).toEqual(['2026-10-23..2026-10-29']);
  });

  it('skips the days already booked (the 23 October case)', () => {
    expect(show(freeRanges(toDay('2026-10-23'), toDay('2026-10-29'), [range('2026-10-23', '2026-10-23')], now))).toEqual(['2026-10-24..2026-10-29']);
  });

  it('splits around a booking in the middle', () => {
    expect(show(freeRanges(toDay('2026-10-23'), toDay('2026-10-29'), [range('2026-10-25', '2026-10-26')], now))).toEqual([
      '2026-10-23..2026-10-24',
      '2026-10-27..2026-10-29',
    ]);
  });

  it('starts today at the earliest, and is empty when every day is taken or past', () => {
    expect(show(freeRanges(toDay('2026-10-18'), toDay('2026-10-22'), [], now))).toEqual(['2026-10-20..2026-10-22']);
    expect(freeRanges(toDay('2026-10-23'), toDay('2026-10-24'), [range('2026-10-01', '2026-10-31')], now)).toEqual([]);
    expect(freeRanges(toDay('2026-10-10'), toDay('2026-10-12'), [], now)).toEqual([]);
  });
});
