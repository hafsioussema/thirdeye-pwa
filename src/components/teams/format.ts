// The Team Leader module is English: dates use en-GB ("Mon 20 Oct"). Days are UTC midnight (src/lib/teams/days.ts).
const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** "2.4 km" under 10 km, "18 km" above. */
export const formatKm = (km: number) => `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
