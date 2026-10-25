import { describe, expect, it } from 'vitest';
import { addDays, dayOf, offerDateIssues } from './dates';

const today = '2026-10-25';
const check = (start: string, end: string, checkStart = true) => offerDateIssues(start, end, { today, checkStart });

describe('offerDateIssues', () => {
  it('accepts a period from today within a year', () => {
    expect(check('2026-10-25', '2026-10-25')).toEqual({});
    expect(check('2026-11-01', '2027-11-01')).toEqual({});
  });

  it('asks for both dates', () => {
    expect(check('', '')).toEqual({ startDate: 'startRequired', endDate: 'endRequired' });
    expect(check('2026-11-01', 'not a date')).toEqual({ endDate: 'endRequired' });
  });

  it('refuses a start in the past or more than a year ahead', () => {
    expect(check('2026-10-24', '2026-10-30').startDate).toBe('startPast');
    expect(check(addDays(today, 366), addDays(today, 370)).startDate).toBe('startTooFar');
    expect(check('2062-10-25', '2062-10-26').startDate).toBe('startTooFar'); // typo for 2026
  });

  it('refuses an end before the start or a period longer than a year', () => {
    expect(check('2026-11-10', '2026-11-09').endDate).toBe('endBeforeStart');
    expect(check('2026-11-01', '2027-11-02').endDate).toBe('tooLong');
  });

  it('lets an unchanged start stay in the past while still checking the end', () => {
    expect(check('2026-10-01', '2026-10-30', false)).toEqual({});
    expect(check('2026-10-01', '2026-09-30', false)).toEqual({ endDate: 'endBeforeStart' });
  });
});

describe('dayOf', () => {
  it('reads form days and ISO dates as UTC days', () => {
    expect(dayOf('2026-11-01')).toBe('2026-11-01');
    expect(dayOf('2026-11-01T09:00:00.000Z')).toBe('2026-11-01');
    expect(dayOf(new Date('2026-11-01T23:30:00Z'))).toBe('2026-11-01');
    expect(dayOf('')).toBeNull();
  });
});
