import { describe, expect, it } from 'vitest';
import { hoursDayState, paidMin, sheetState } from './hours-rules';

const base = { today: '2026-11-04', nowMin: 12 * 60, shiftTo: '17:00', checkedIn: false, checkedOut: false, fixed: false };

describe('hours day state', () => {
  it('is pending for a later day or a shift still running today', () => {
    expect(hoursDayState({ ...base, day: '2026-11-05' })).toBe('pending');
    expect(hoursDayState({ ...base, day: '2026-11-04' })).toBe('pending');
    expect(hoursDayState({ ...base, day: '2026-11-04', checkedIn: true })).toBe('pending');
  });

  it('gives the promoter two hours after the shift to check out, then needs a fix', () => {
    const today = { ...base, day: '2026-11-04', checkedIn: true };
    expect(hoursDayState({ ...today, nowMin: 18 * 60 })).toBe('pending');
    expect(hoursDayState({ ...today, nowMin: 19 * 60 })).toBe('no-departure');
    expect(hoursDayState({ ...base, day: '2026-11-03', checkedIn: true })).toBe('no-departure');
  });

  it('is done when checked out, corrected, or without a check-in once the shift is over', () => {
    expect(hoursDayState({ ...base, day: '2026-11-03', checkedIn: true, checkedOut: true })).toBe('done');
    expect(hoursDayState({ ...base, day: '2026-11-03', checkedIn: true, fixed: true })).toBe('done');
    expect(hoursDayState({ ...base, day: '2026-11-03' })).toBe('done');
    expect(hoursDayState({ ...base, day: '2026-11-04', nowMin: 17 * 60 })).toBe('done');
    // A correction counts even on a later day (set ahead is refused by the server, not here).
    expect(hoursDayState({ ...base, day: '2026-11-05', fixed: true })).toBe('done');
  });
});

describe('sheet state', () => {
  it('orders approved, open, to fix, ready', () => {
    expect(sheetState(['pending'], true)).toBe('approved');
    expect(sheetState(['done', 'pending', 'no-departure'], false)).toBe('to-fix'); // fix it now, even mid-week
    expect(sheetState(['done', 'pending'], false)).toBe('open');
    expect(sheetState(['done', 'no-departure'], false)).toBe('to-fix');
    expect(sheetState(['done', 'done'], false)).toBe('ready');
    expect(sheetState([], false)).toBe('ready');
  });
});

describe('paid minutes', () => {
  it("takes the manager's correction first, even zero", () => {
    expect(paidMin(470, null)).toBe(470);
    expect(paidMin(null, 450)).toBe(450);
    expect(paidMin(470, 0)).toBe(0);
    expect(paidMin(null, undefined)).toBe(0);
  });
});
