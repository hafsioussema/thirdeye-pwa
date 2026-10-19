import { type Day, today } from '../teams/days';
import type { CampaignStatus } from './types';

type Dated = { startsAt: Date; endsAt: Date; launchedAt?: Date | null; archivedAt?: Date | null };

/** The status is derived, never stored: it can't go stale and needs no scheduled job. */
export function statusOf(c: Dated, now: Day = today()): CampaignStatus {
  if (c.archivedAt) return 'archived';
  if (!c.launchedAt) return 'draft';
  if (now < c.startsAt) return 'planned';
  if (now > c.endsAt) return 'finished';
  return 'active';
}

/** The same rule as a MongoDB filter, so lists can be filtered by status in the query. */
export function statusFilter(status: CampaignStatus, now: Day = today()): Record<string, unknown> {
  const live = { archivedAt: null, launchedAt: { $ne: null } };
  switch (status) {
    case 'archived':
      return { archivedAt: { $ne: null } };
    case 'draft':
      return { archivedAt: null, launchedAt: null };
    case 'planned':
      return { ...live, startsAt: { $gt: now } };
    case 'active':
      return { ...live, startsAt: { $lte: now }, endsAt: { $gte: now } };
    case 'finished':
      return { ...live, endsAt: { $lt: now } };
  }
}

/** A draft can always be edited; a launched campaign only until its last day. Archived ones never. */
export const editableFilter = (now: Day = today()) => ({ archivedAt: null, $or: [{ launchedAt: null }, { endsAt: { $gte: now } }] });
