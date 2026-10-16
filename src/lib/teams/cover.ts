// Finding cover for a store from the Team map: the days to cover and who could go, nearest first.
// Shared by the client map and its tests (no server-only imports here).
import { distanceKm, storeKey } from './map';
import type { AvailablePromoter, TeamMember } from './schemas';

const DAY_MS = 86_400_000;
const time = (day: string) => new Date(`${day}T00:00:00Z`).getTime();
/** "2026-10-20" + n days. */
export const shiftDay = (day: string, n: number) => new Date(time(day) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * The gap at a store around `day`: from the day after the last period before it to the day before the next one,
 * never before today.
 */
export function gapAround(members: TeamMember[], key: string, day: string, today: string): { from: string; to: string } {
  let prevEnd: string | null = null;
  let nextStart: string | null = null;
  for (const m of members) {
    if (storeKey(m) !== key || m.status === 'cancelled') continue;
    if (m.endsAt < day && (!prevEnd || m.endsAt > prevEnd)) prevEnd = m.endsAt;
    if (m.startsAt > day && (!nextStart || m.startsAt < nextStart)) nextStart = m.startsAt;
  }
  const from = prevEnd ? shiftDay(prevEnd, 1) : day;
  return { from: from < today ? today : from > day ? day : from, to: nextStart ? shiftDay(nextStart, -1) : day };
}

export type Candidate = AvailablePromoter & {
  /** Straight-line km from the store they work at closest in time to the day; null without a pinned store in this team. */
  km: number | null;
  /** That store, where the line on the map starts. */
  from: { name: string; lat: number; lng: number } | null;
};

/**
 * Free promoters (from /api/teams/available-promoters) ranked for a store: those working nearby around that day
 * first. Only this PM's own team tells where someone works, so promoters from outside the team come last, by name.
 */
export function rankCandidates(available: AvailablePromoter[], members: TeamMember[], target: { lat: number; lng: number }, day: string): Candidate[] {
  const apart = (m: TeamMember) => (m.endsAt < day ? time(day) - time(m.endsAt) : Math.max(0, time(m.startsAt) - time(day)));
  return available
    .map((p) => {
      const rows = members.filter((m) => m.promoter.id === p.id && m.location && m.status !== 'cancelled');
      const near = rows.sort((a, b) => apart(a) - apart(b))[0];
      if (!near?.location) return { ...p, km: null, from: null };
      const from = { name: near.storeName ?? near.place ?? '', lat: near.location.lat, lng: near.location.lng };
      return { ...p, km: distanceKm(from, target), from };
    })
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.name.localeCompare(b.name));
}
