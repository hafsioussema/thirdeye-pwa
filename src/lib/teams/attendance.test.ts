import { describe, expect, it } from 'vitest';
import { checkInWindow, countPresence, daysWithin, formatWorked, isWorkDay, onSiteOf, presenceOf, storeClock, trimToWorkDays, weekDayOf, workedMin } from './attendance';

// Tunisia is UTC+1 all year: 08:00Z is 09:00 at the store.
const at = (iso: string) => new Date(iso);
const shift = { from: '09:00', to: '17:00' };

describe('storeClock', () => {
  it('reads the day and the time in Tunisia', () => {
    expect(storeClock(at('2026-11-03T08:04:00Z'))).toEqual({ day: '2026-11-03', minutes: 9 * 60 + 4 });
    // 23:30Z is already the next day at the store.
    expect(storeClock(at('2026-11-03T23:30:00Z'))).toEqual({ day: '2026-11-04', minutes: 30 });
  });
});

describe('presenceOf', () => {
  const day = '2026-11-03';
  it('is present when checked in within the grace minutes, late after', () => {
    expect(presenceOf({ day, shift, checkedInAt: at('2026-11-03T08:15:00Z'), now: at('2026-11-03T12:00:00Z') })).toEqual({ presence: 'present', lateMin: 0 });
    expect(presenceOf({ day, shift, checkedInAt: at('2026-11-03T07:40:00Z'), now: at('2026-11-03T12:00:00Z') })).toEqual({ presence: 'present', lateMin: 0 });
    expect(presenceOf({ day, shift, checkedInAt: at('2026-11-03T08:22:00Z'), now: at('2026-11-03T12:00:00Z') })).toEqual({ presence: 'late', lateMin: 22 });
  });

  it('is due before the start, missing once the grace minutes are over, absent after the shift', () => {
    expect(presenceOf({ day, shift, checkedInAt: null, now: at('2026-11-03T07:50:00Z') }).presence).toBe('due');
    expect(presenceOf({ day, shift, checkedInAt: null, now: at('2026-11-03T08:15:00Z') }).presence).toBe('due');
    expect(presenceOf({ day, shift, checkedInAt: null, now: at('2026-11-03T08:16:00Z') })).toEqual({ presence: 'missing', lateMin: 16 });
    expect(presenceOf({ day, shift, checkedInAt: null, now: at('2026-11-03T16:00:00Z') }).presence).toBe('absent');
  });

  it('is reported when the promoter said they could not come, unless they came after all', () => {
    expect(presenceOf({ day, shift, checkedInAt: null, now: at('2026-11-03T12:00:00Z'), reported: true }).presence).toBe('reported');
    expect(presenceOf({ day: '2026-11-05', shift, checkedInAt: null, now: at('2026-11-03T12:00:00Z'), reported: true }).presence).toBe('reported');
    expect(presenceOf({ day, shift, checkedInAt: at('2026-11-03T08:05:00Z'), now: at('2026-11-03T12:00:00Z'), reported: true }).presence).toBe('present');
  });

  it('is absent on a past day and upcoming on a later one', () => {
    expect(presenceOf({ day: '2026-11-02', shift, checkedInAt: null, now: at('2026-11-03T07:00:00Z') }).presence).toBe('absent');
    expect(presenceOf({ day: '2026-11-04', shift, checkedInAt: null, now: at('2026-11-03T20:00:00Z') }).presence).toBe('upcoming');
  });
});

describe('checkInWindow', () => {
  it('opens two hours before the start and closes at the end of the shift', () => {
    expect(checkInWindow(shift, at('2026-11-03T05:59:00Z'))).toBe('early');
    expect(checkInWindow(shift, at('2026-11-03T06:00:00Z'))).toBe('open');
    expect(checkInWindow(shift, at('2026-11-03T15:59:00Z'))).toBe('open');
    expect(checkInWindow(shift, at('2026-11-03T16:00:00Z'))).toBe('closed');
  });
});

describe('onSiteOf', () => {
  it('allows the phone accuracy, up to 200 m', () => {
    expect(onSiteOf(250, 10)).toBe(true);
    expect(onSiteOf(420, 150)).toBe(true);
    expect(onSiteOf(900, 5000)).toBe(false);
    expect(onSiteOf(null, 10)).toBeNull();
  });
});

describe('daysWithin and countPresence', () => {
  it('clips an assignment to a period', () => {
    expect(daysWithin({ startsAt: '2026-10-30', endsAt: '2026-11-02' }, '2026-11-01', '2026-11-30')).toEqual(['2026-11-01', '2026-11-02']);
    expect(daysWithin({ startsAt: '2026-12-01', endsAt: '2026-12-02' }, '2026-11-01', '2026-11-30')).toEqual([]);
  });

  it('counts only decided days in the rates', () => {
    expect(countPresence(['present', 'present', 'late', 'absent', 'missing', 'due'])).toEqual({ present: 2, late: 1, absent: 1, reported: 0, missing: 1, rate: 75, punctuality: 67 });
    expect(countPresence(['present', 'reported'])).toMatchObject({ reported: 1, rate: 50 });
    expect(countPresence(['due', 'upcoming'])).toEqual({ present: 0, late: 0, absent: 0, reported: 0, missing: 0, rate: null, punctuality: null });
  });
});

describe('workedMin', () => {
  it('counts the minutes between arrival and departure', () => {
    expect(workedMin({ at: '2026-11-03T08:00:00Z', leftAt: '2026-11-03T15:50:00Z' })).toBe(470);
    expect(workedMin({ at: '2026-11-03T08:00:00Z', leftAt: null })).toBeNull();
    expect(formatWorked(470)).toBe('7 h 50');
  });
});

describe('work days', () => {
  const mf = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
  it('names the week day and keeps only the days worked', () => {
    expect(weekDayOf('2026-11-09')).toBe('monday');
    expect(weekDayOf('2026-11-15')).toBe('sunday');
    expect(isWorkDay({ workDays: mf }, '2026-11-14')).toBe(false); // Saturday
    expect(isWorkDay({}, '2026-11-14')).toBe(true); // no work days: every day
    expect(daysWithin({ startsAt: '2026-11-13', endsAt: '2026-11-17', workDays: mf }, '2026-11-01', '2026-11-30')).toEqual(['2026-11-13', '2026-11-16', '2026-11-17']);
  });
  it('narrows a period to its first and last work days, or none', () => {
    expect(trimToWorkDays({ workDays: mf }, '2026-11-14', '2026-11-21')).toEqual({ startsAt: '2026-11-16', endsAt: '2026-11-20' });
    expect(trimToWorkDays({ workDays: mf }, '2026-11-14', '2026-11-15')).toBeNull();
    expect(trimToWorkDays({}, '2026-11-14', '2026-11-15')).toEqual({ startsAt: '2026-11-14', endsAt: '2026-11-15' });
  });
});
