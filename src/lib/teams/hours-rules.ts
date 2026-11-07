// Hours approval rules, pure (no server-only imports): which days of a week still need the project manager, and
// whether a promoter's week can be approved. Days are "YYYY-MM-DD", times are store time (src/lib/teams/attendance.ts).
import { minutesOf } from './attendance';

/**
 * After the end of the shift, a promoter still checked in has this long to check out before the day needs a fix
 * (they may stay a little late, or check out on the way home).
 */
export const CHECK_OUT_GRACE_MIN = 120;

/**
 * One working day, for the hours:
 * - `done`: the time is known (checked in and out, corrected by the PM, or no check-in once the shift is over: 0);
 * - `pending`: not over yet (a later day, or today's shift still running);
 * - `no-departure`: checked in but never checked out, and the PM has not set the time yet.
 */
export type HoursDayState = 'done' | 'pending' | 'no-departure';

export function hoursDayState(o: { day: string; today: string; nowMin: number; shiftTo: string; checkedIn: boolean; checkedOut: boolean; fixed: boolean }): HoursDayState {
  if (o.fixed) return 'done';
  if (o.day > o.today) return 'pending';
  const over = o.day < o.today || o.nowMin >= minutesOf(o.shiftTo);
  if (o.checkedIn && !o.checkedOut) return o.day < o.today || o.nowMin >= minutesOf(o.shiftTo) + CHECK_OUT_GRACE_MIN ? 'no-departure' : 'pending';
  if (!o.checkedIn && !over) return 'pending';
  return 'done';
}

/**
 * What a promoter's week is for the PM: approved, a day to fix (said first, even while the week runs: the PM can set
 * it now), still running, or ready to approve.
 */
export type SheetState = 'approved' | 'open' | 'to-fix' | 'ready';

export function sheetState(days: HoursDayState[], approved: boolean): SheetState {
  if (approved) return 'approved';
  if (days.includes('no-departure')) return 'to-fix';
  if (days.includes('pending')) return 'open';
  return 'ready';
}

/** The minutes that count (and get paid): the PM's correction when there is one, else check-in to check-out. */
export const paidMin = (checkedMin: number | null, fixMin: number | null | undefined) => fixMin ?? checkedMin ?? 0;
