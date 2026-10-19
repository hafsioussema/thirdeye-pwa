// The brand area is French. Days travel as "YYYY-MM-DD" and are UTC midnight (src/lib/teams/days.ts).
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const tndFormat = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** "2026-10-20" -> "20 oct. 2026". */
export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

/** 1250.5 -> "1 250,5 TND". */
export const formatTnd = (amount: number) => `${tndFormat.format(amount)} TND`;
