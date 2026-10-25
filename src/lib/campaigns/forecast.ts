import { addDays, type Day, dayString } from '../teams/days';
import { sumTnd } from './types';

// Shared by the server and client components: no server-only imports here.

export const FORECAST_STATUSES = ['not_enough_data', 'on_track', 'at_risk', 'over'] as const;
export type ForecastStatus = (typeof FORECAST_STATUSES)[number];

export interface Forecast {
  status: ForecastStatus;
  /** Spending pace in TND per day (trend of the cumulative spend). 0 when there is not enough data. */
  dailyRate: number;
  /** Spent so far plus the pace times the days left until the last day. */
  projectedTotal: number;
  /** projectedTotal / budget, in %, one decimal. */
  projectedPercent: number;
  /** Day the budget runs out at this pace, when that happens before the end of the campaign; else null. */
  exhaustionDate: string | null;
  /** Days left after today until the last day of the campaign (0 once it is over). */
  daysLeft: number;
  /** Number of expenses the trend is based on. */
  basedOn: number;
}

const DAY_MS = 86_400_000;
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const percent = (v: number, of: number) => (of > 0 ? Math.round((v / of) * 1000) / 10 : 0);

/**
 * Budget forecast from the expenses alone, no AI: a least-squares line through the cumulative spend per day gives the
 * pace, which is projected to the last day. Needs at least 2 expenses on 2 different days. Exact and explainable, so
 * an AI explanation built on top of it never has to (and never may) invent a number.
 */
export function forecastBudget(
  c: { budget: number; endsAt: Day },
  expenses: { amount: number; spentOn: Day }[],
  now: Day,
): Forecast {
  const spent = sumTnd(expenses.map((e) => e.amount));
  const daysLeft = Math.max(0, Math.round((c.endsAt.getTime() - now.getTime()) / DAY_MS));
  const base = { daysLeft, basedOn: expenses.length };

  // Cumulative spend per distinct day, oldest first.
  const perDay = new Map<number, number>();
  for (const e of expenses) perDay.set(e.spentOn.getTime(), sumTnd([perDay.get(e.spentOn.getTime()) ?? 0, e.amount]));
  const days = [...perDay.keys()].sort((a, b) => a - b);

  if (days.length < 2) {
    return { ...base, status: spent > c.budget ? 'over' : 'not_enough_data', dailyRate: 0, projectedTotal: spent, projectedPercent: percent(spent, c.budget), exhaustionDate: null };
  }

  let running = 0;
  const points = days.map((d) => {
    running += perDay.get(d)!;
    return { x: (d - days[0]) / DAY_MS, y: running };
  });
  const mx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const my = points.reduce((s, p) => s + p.y, 0) / points.length;
  const cov = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const varX = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  // The cumulative spend never goes down, so the slope is >= 0; fall back to the plain average just in case.
  const slope = varX > 0 && cov > 0 ? cov / varX : spent / Math.max(1, (now.getTime() - days[0]) / DAY_MS + 1);
  const dailyRate = round3(slope);

  const projectedTotal = round3(spent + dailyRate * daysLeft);
  const remaining = c.budget - spent;
  let exhaustionDate: string | null = null;
  if (remaining > 0 && dailyRate > 0) {
    const day = addDays(now, Math.ceil(remaining / dailyRate));
    if (day <= c.endsAt) exhaustionDate = dayString(day);
  }

  const status: ForecastStatus = spent > c.budget ? 'over' : projectedTotal > c.budget ? 'at_risk' : 'on_track';
  return { ...base, status, dailyRate, projectedTotal, projectedPercent: percent(projectedTotal, c.budget), exhaustionDate };
}
