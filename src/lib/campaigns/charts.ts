// Pure shaping of expenses for the dashboard charts. Shared with client components: no server-only imports here.
import { addDays, dayString, type Day } from '../teams/days';
import { EXPENSE_CATEGORIES, type ExpenseCategory, sumTnd } from './types';

type Row = { amount: number; category: ExpenseCategory; spentOn: Date };

export type WeekPoint = { week: string; total: number };
export type CategoryPoint = { category: ExpenseCategory; spent: number };
export type SpendingView = { weekly: WeekPoint[]; byCategory: CategoryPoint[] };

/** At most this many weeks are drawn; older spend still counts in the running total. */
export const MAX_WEEKS = 26;

/** The Monday of a day's week. */
export const weekOf = (d: Day): Day => addDays(d, -((d.getUTCDay() + 6) % 7));

/** Cumulative spend at the end of each week, from the first expense's week to today's (empty weeks included). */
export function weeklyCumulative(rows: Row[], now: Day): WeekPoint[] {
  if (!rows.length) return [];
  const perWeek = new Map<string, number[]>();
  for (const r of rows) {
    const k = dayString(weekOf(r.spentOn));
    perWeek.set(k, [...(perWeek.get(k) ?? []), r.amount]);
  }
  const first = weekOf(new Date(Math.min(...rows.map((r) => r.spentOn.getTime()))));
  const last = weekOf(now);
  const points: WeekPoint[] = [];
  let running = 0;
  for (let w = first; w <= last; w = addDays(w, 7)) {
    running = sumTnd([running, ...(perWeek.get(dayString(w)) ?? [])]);
    points.push({ week: dayString(w), total: running });
  }
  return points.slice(-MAX_WEEKS);
}

/** Spend per category, in the fixed category order (zeros included, so bars never move). */
export const spendByCategory = (rows: Row[]): CategoryPoint[] =>
  EXPENSE_CATEGORIES.map((category) => ({ category, spent: sumTnd(rows.filter((r) => r.category === category).map((r) => r.amount)) }));
