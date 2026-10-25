// Assignments are planned in whole days. A day travels as "YYYY-MM-DD" and is stored as UTC midnight,
// so comparisons never depend on the server's time zone.

export type Day = Date;

/** "2026-10-15" -> Date at UTC midnight. Callers validate the format first (see `day` in schemas.ts). */
export const toDay = (s: string): Day => new Date(`${s}T00:00:00.000Z`);

/** Date -> "2026-10-15". */
export const dayString = (d: Date): string => d.toISOString().slice(0, 10);

/** Today as a UTC day. */
export const today = (now = new Date()): Day => toDay(dayString(now));

export const addDays = (d: Day, n: number): Day => new Date(d.getTime() + n * 86_400_000);

/** True when "YYYY-MM-DD" names a real calendar day (rejects 2026-02-30). */
export const isRealDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && dayString(toDay(s)) === s;

export type AssignmentStatus = 'planned' | 'active' | 'finished' | 'ended' | 'cancelled';

/** The status is derived, never stored: it can't go stale and needs no scheduled job. */
export function statusOf(a: { startsAt: Date; endsAt: Date; endedAt?: Date | null; cancelledAt?: Date | null }, now: Day = today()): AssignmentStatus {
  if (a.cancelledAt) return 'cancelled';
  if (a.endedAt) return 'ended';
  if (now < a.startsAt) return 'planned';
  if (now > a.endsAt) return 'finished';
  return 'active';
}

/** Two inclusive day ranges share at least one day. */
export const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }): boolean =>
  a.startsAt <= b.endsAt && a.endsAt >= b.startsAt;

/**
 * The runs of free days in [from, to], from `now` on (assignments never start in the past), around the `busy` ranges
 * of other assignments. Used when accepting an applicant who is already booked on part of an offer's period.
 */
export function freeRanges(from: Day, to: Day, busy: { startsAt: Day; endsAt: Day }[], now: Day = today()): { startsAt: Day; endsAt: Day }[] {
  const out: { startsAt: Day; endsAt: Day }[] = [];
  let run: { startsAt: Day; endsAt: Day } | null = null;
  for (let d = from < now ? now : from; d <= to; d = addDays(d, 1)) {
    const taken = busy.some((b) => b.startsAt <= d && d <= b.endsAt);
    if (taken) run = null;
    else if (run) run.endsAt = d;
    else out.push((run = { startsAt: d, endsAt: d }));
  }
  return out;
}
