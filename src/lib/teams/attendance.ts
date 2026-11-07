// Attendance: when a promoter is expected and whether they checked in on time. Pure, shared by the server and the
// client (no server-only imports). Shift hours are store time (Tunisia); days are "YYYY-MM-DD" (src/lib/teams/days.ts).

/** Stores are in Tunisia: shifts, check-in times and "today" for attendance are read there. */
export const STORE_TIME_ZONE = 'Africa/Tunis';
/** Hours of an assignment saved before shifts existed, or added without hours. */
export const DEFAULT_SHIFT = { from: '09:00', to: '17:00' } as const;
/** A check-in up to this many minutes after the start of the shift is on time. Later, the promoter is late. */
export const GRACE_MIN = 15;
/** Check-in opens this many minutes before the shift starts. */
export const OPENS_BEFORE_MIN = 120;
/** Within this distance of the stand's pin (metres, plus the phone's accuracy up to 200 m) the promoter is on site. */
export const ON_SITE_M = 300;

export type Shift = { from: string; to: string };

/** An assignment's working hours: the ones the PM gave, or the default day. */
export const shiftOf = (r: { shift?: { from?: string; to?: string } | null }): Shift =>
  r.shift?.from && r.shift?.to ? { from: r.shift.from, to: r.shift.to } : { ...DEFAULT_SHIFT };

/**
 * One working day of a promoter:
 * - `present`: checked in on time; `late`: checked in more than GRACE_MIN after the start;
 * - `missing`: the shift started more than GRACE_MIN ago and nobody checked in (the PM is alerted);
 * - `reported`: no check-in, but the promoter told the PM beforehand they could not come (with a reason);
 * - `absent`: the shift is over, or the day is past, without a check-in;
 * - `due`: today, the shift has not started yet (or is within the grace minutes); `upcoming`: a later day.
 */
export type Presence = 'present' | 'late' | 'missing' | 'reported' | 'absent' | 'due' | 'upcoming';
export const PRESENCES = ['present', 'late', 'missing', 'reported', 'absent', 'due', 'upcoming'] as const;

/** Why a promoter cannot come, when they report it from their phone. */
export const ABSENCE_REASONS = ['sick', 'transport', 'family', 'other'] as const;
export type AbsenceReason = (typeof ABSENCE_REASONS)[number];

/** "09:30" -> 570. */
export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** 570 -> "09:30". */
export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: STORE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The store's calendar day and minutes since its midnight, at an instant. */
export function storeClock(at: Date): { day: string; minutes: number } {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** Today in store time, "YYYY-MM-DD". */
export const storeToday = (now = new Date()) => storeClock(now).day;

/** "09:04", store time. */
export const storeTime = (at: Date | string) => hhmm(storeClock(new Date(at)).minutes);

/** How a promoter stands on `day` of their assignment, at `now`. `lateMin`: minutes after the start (late or missing). */
export function presenceOf(o: { day: string; shift: Shift; checkedInAt: Date | string | null; now: Date; reported?: boolean }): { presence: Presence; lateMin: number } {
  const clock = storeClock(o.now);
  const start = minutesOf(o.shift.from);
  if (o.checkedInAt) {
    const at = storeClock(new Date(o.checkedInAt));
    const lateMin = at.day === o.day ? Math.max(0, at.minutes - start) : 0;
    return lateMin > GRACE_MIN ? { presence: 'late', lateMin } : { presence: 'present', lateMin: 0 };
  }
  if (o.reported) return { presence: 'reported', lateMin: 0 };
  if (o.day > clock.day) return { presence: 'upcoming', lateMin: 0 };
  if (o.day < clock.day || clock.minutes >= minutesOf(o.shift.to)) return { presence: 'absent', lateMin: 0 };
  if (clock.minutes > start + GRACE_MIN) return { presence: 'missing', lateMin: clock.minutes - start };
  return { presence: 'due', lateMin: 0 };
}

/** A check-in for today's shift is taken from OPENS_BEFORE_MIN before the start until the end of the shift. */
export function checkInWindow(shift: Shift, now: Date): 'open' | 'early' | 'closed' {
  const { minutes } = storeClock(now);
  if (minutes < minutesOf(shift.from) - OPENS_BEFORE_MIN) return 'early';
  if (minutes >= minutesOf(shift.to)) return 'closed';
  return 'open';
}

/** A time taken on the phone without a network is accepted up to this long after (the next morning at the latest). */
export const OFFLINE_MAX_MIN = 18 * 60;
/** Sent more than this after it was taken: shown as "sent offline". */
export const OFFLINE_AFTER_MIN = 2;

/** On site when close enough to the stand's pin; null when the position or the pin is unknown. */
export function onSiteOf(distanceM: number | null, accuracyM: number | null): boolean | null {
  if (distanceM === null) return null;
  return distanceM <= ON_SITE_M + Math.min(accuracyM ?? 0, 200);
}

/**
 * Week days a mission works, as job offers name them (`schedule.days`): a mission with `workDays` works only those
 * days between its two dates (an offer for Monday to Friday leaves the weekend off); without, every day.
 */
export const WEEK_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
export type WorkDayName = (typeof WEEK_DAYS)[number];

/** "2026-11-09" -> "monday". */
export const weekDayOf = (day: string): WorkDayName => WEEK_DAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];

/** Whether the mission works that week day (always without `workDays`). The dates are not checked here. */
export const isWorkDay = (a: { workDays?: readonly string[] | null }, day: string) => !a.workDays?.length || a.workDays.includes(weekDayOf(day));

/** The working days of an assignment inside [from, to], "YYYY-MM-DD", in order (its `workDays` only, when set). */
export function daysWithin(a: { startsAt: string; endsAt: string; workDays?: readonly string[] | null }, from: string, to: string): string[] {
  const first = a.startsAt > from ? a.startsAt : from;
  const last = a.endsAt < to ? a.endsAt : to;
  const out: string[] = [];
  for (let t = Date.parse(`${first}T00:00:00Z`); t <= Date.parse(`${last}T00:00:00Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (isWorkDay(a, day)) out.push(day);
  }
  return out;
}

/** [from, to] narrowed to its first and last working days, or null when it has none. */
export function trimToWorkDays(a: { workDays?: readonly string[] | null }, from: string, to: string): { startsAt: string; endsAt: string } | null {
  const days = daysWithin({ startsAt: from, endsAt: to, workDays: a.workDays }, from, to);
  return days.length ? { startsAt: days[0], endsAt: days.at(-1)! } : null;
}

export type PresenceCounts = { present: number; late: number; absent: number; reported: number; missing: number; rate: number | null; punctuality: number | null };

/**
 * Counts of decided days (present, late, reported, absent; `missing` is today and not decided yet). `rate`: share of
 * decided days the promoter came (present or late; a reported absence is still a day without them), `punctuality`:
 * share of those on time; both in % or null without data.
 */
export function countPresence(list: Presence[]): PresenceCounts {
  const n = (p: Presence) => list.filter((x) => x === p).length;
  const present = n('present');
  const late = n('late');
  const absent = n('absent');
  const reported = n('reported');
  const came = present + late;
  return {
    present,
    late,
    absent,
    reported,
    missing: n('missing'),
    rate: came + absent + reported ? Math.round((came / (came + absent + reported)) * 100) : null,
    punctuality: came ? Math.round((present / came) * 100) : null,
  };
}

/** Order of the "Today" list: what needs the PM first. */
export const PRESENCE_ORDER: Record<Presence, number> = { missing: 0, reported: 1, late: 2, absent: 3, due: 4, present: 5, upcoming: 6 };

/** Minutes between arrival and departure, or null while the promoter has not checked out. */
export const workedMin = (c: { at: Date | string; leftAt?: Date | string | null } | null | undefined) =>
  c?.leftAt ? Math.max(0, Math.round((new Date(c.leftAt).getTime() - new Date(c.at).getTime()) / 60_000)) : null;

/** 470 -> "7 h 50". */
export const formatWorked = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;

export type Goals = { sales: number | null; contacts: number | null };

/** A mission's daily goals, or null when the PM set none. */
export const goalsOf = (r: { goals?: { sales?: number | null; contacts?: number | null } | null }): Goals | null =>
  r.goals && (r.goals.sales != null || r.goals.contacts != null) ? { sales: r.goals.sales ?? null, contacts: r.goals.contacts ?? null } : null;

/** Share of a goal reached, in % (can pass 100), or null without a goal. */
export const goalPct = (done: number, goal: number | null | undefined) => (goal ? Math.round((done / goal) * 100) : null);
