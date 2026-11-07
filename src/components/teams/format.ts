// The Team Leader module is English: dates use en-GB ("Mon 20 Oct"). Days are UTC midnight (src/lib/teams/days.ts).
const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** "2.4 km" under 10 km, "18 km" above. */
export const formatKm = (km: number) => `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;

// "monday" -> "Mon": 2026-11-09 is a Monday, so day i of the week is that date + i.
const weekDayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export const weekDayName = (i: number) => weekDayShort.format(new Date(Date.UTC(2026, 10, 9 + i)));

/**
 * The work days of a mission in words, runs of days joined: ["monday".."friday"] -> "Mon to Fri", ["monday",
 * "wednesday", "friday"] -> "Mon, Wed, Fri". `range` says a run ("{from} to {to}" from messages).
 */
export function formatWorkDays(days: readonly string[], range: (from: string, to: string) => string) {
  const idx = WEEK.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const runs: [number, number][] = [];
  for (const i of idx) {
    const last = runs.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }
  return runs.map(([a, b]) => (b - a >= 2 ? range(weekDayName(a), weekDayName(b)) : a === b ? weekDayName(a) : `${weekDayName(a)}, ${weekDayName(b)}`)).join(", ");
}
