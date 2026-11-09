// Week planner data, shared by the server page and the API (no server-only imports here).
import { isWorkDay } from './attendance';
import { storesOnDay } from './map';
import type { TeamMember } from './schemas';

/** Monday of the week of `day` ("YYYY-MM-DD"). */
export function weekStartOf(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const weekday = (new Date(t).getUTCDay() + 6) % 7; // Monday 0 ... Sunday 6
  return new Date(t - weekday * 86_400_000).toISOString().slice(0, 10);
}

/** The 7 days from `start`. */
export const weekDays = (start: string) =>
  Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

export const shiftWeek = (start: string, weeks: number) => new Date(Date.parse(`${start}T00:00:00Z`) + weeks * 7 * 86_400_000).toISOString().slice(0, 10);

/** On the team that day: any assignment covering it that was not cancelled, on one of its work days (past days included, unlike the map). */
export const onDay = (m: TeamMember, day: string) => m.status !== 'cancelled' && m.startsAt <= day && m.endsAt >= day && isWorkDay(m, day);

export type WeekDay = {
  day: string;
  /** Who works that day, by name. */
  members: TeamMember[];
  /** Stores with nobody between two periods that day (from today on; a past day is history, not a gap). */
  needsCover: string[];
};

export type WeekRow = { promoter: TeamMember['promoter']; cells: (TeamMember | null)[] };

/** One week: who works each day, and the gaps the PM still has to fill. */
export function weekPlan(members: TeamMember[], start: string, today: string): WeekDay[] {
  return weekDays(start).map((day) => ({
    day,
    members: members.filter((m) => onDay(m, day)).sort((a, b) => a.promoter.name.localeCompare(b.promoter.name)),
    needsCover: day >= today ? storesOnDay(members, day).stores.filter((s) => s.uncovered && !s.members.length).map((s) => s.name) : [],
  }));
}

/** The desktop grid: one row per promoter working that week, one cell per day (their assignment that day, or null). */
export function weekRows(days: WeekDay[]): WeekRow[] {
  const rows = new Map<string, WeekRow>();
  days.forEach((d, i) => {
    for (const m of d.members) {
      const row = rows.get(m.promoter.id) ?? { promoter: m.promoter, cells: Array<TeamMember | null>(days.length).fill(null) };
      row.cells[i] = m;
      rows.set(m.promoter.id, row);
    }
  });
  return [...rows.values()].sort((a, b) => a.promoter.name.localeCompare(b.promoter.name));
}
