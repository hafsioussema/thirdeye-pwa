// The brand area is French. Days travel as "YYYY-MM-DD" and are UTC midnight (src/lib/teams/days.ts).
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const tndFormat = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** "2026-10-20" -> "20 oct. 2026". */
export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

/** 1250.5 -> "1 250,5 TND". */
export const formatTnd = (amount: number) => `${tndFormat.format(amount)} TND`;

/** "1250,5" or "1250.5" -> 1250.5; null unless above 0 with at most 3 decimals (the API refuses more). */
export const parseTnd = (raw: string) => {
  const v = Number(raw.trim().replace(/\s/g, "").replace(",", "."));
  return raw.trim() && Number.isFinite(v) && v > 0 && Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6 ? v : null;
};

const shortDayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** "2026-10-05" -> "5 oct.". */
export const formatShortDay = (day: string) => shortDayFormat.format(new Date(`${day}T00:00:00Z`));
