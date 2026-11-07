import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamSwap } from '@/models/TeamSwap';
import { TeamUnavailability } from '@/models/TeamUnavailability';
import { storeToday } from './attendance';
import { dayString, toDay } from './days';
import type { MyUnavailability, UnavailabilityBody } from './schemas';

/** How many coming periods a promoter can have at once, and how long one can be. */
const MAX_PERIODS = 20;
const MAX_DAYS = 92;

const overlapping = (from: Date, to: Date) => ({ startsAt: { $lte: to }, endsAt: { $gte: from } });
const toMine = (r: { _id: Types.ObjectId; startsAt: Date; endsAt: Date; note?: string }) => ({ id: String(r._id), startsAt: dayString(r.startsAt), endsAt: dayString(r.endsAt), note: r.note ?? null });

/** The promoter's coming periods (not over yet), earliest first. */
export async function myUnavailability(sp: Principal): Promise<MyUnavailability[]> {
  const rows = await TeamUnavailability.find({ promoterId: sp.id, endsAt: { $gte: toDay(storeToday()) } }).sort({ startsAt: 1 }).limit(MAX_PERIODS).lean();
  return rows.map(toMine);
}

/**
 * The promoter says they cannot work from `startsAt` to `endsAt` (today or later, 92 days at most). Not over a day
 * they already have a mission (409 `HAS_MISSION`: "I can't come" on that mission tells their manager instead), nor a
 * colleague's day they agreed to take (409 `HAS_SWAP`), not over another of their periods (409 `OVERLAP`).
 */
export async function addUnavailability(sp: Principal, b: UnavailabilityBody) {
  const from = toDay(b.startsAt);
  const to = toDay(b.endsAt);
  if (b.startsAt < storeToday()) throw new HttpError(400, 'startsAt: must be today or later');
  if ((to.getTime() - from.getTime()) / 86_400_000 + 1 > MAX_DAYS) throw new HttpError(400, `endsAt: a period is ${MAX_DAYS} days at most`);
  const mission = await TeamAssignment.findOne({ promoterId: sp.id, cancelledAt: null, ...overlapping(from, to) }, { startsAt: 1, endsAt: 1 }).sort({ startsAt: 1 }).lean();
  if (mission) throw new HttpError(409, `You have a mission from ${dayString(mission.startsAt)} to ${dayString(mission.endsAt)}`, 'HAS_MISSION');
  // They agreed to take a colleague's day then: that day is promised, they withdraw from the swap first.
  if (await TeamSwap.exists({ toId: sp.id, status: 'accepted', day: { $gte: from, $lte: to } })) throw new HttpError(409, "You agreed to take a colleague's day in this period", 'HAS_SWAP');
  if (await TeamUnavailability.exists({ promoterId: sp.id, ...overlapping(from, to) })) throw new HttpError(409, 'You already said you cannot work on some of these days', 'OVERLAP');
  if ((await TeamUnavailability.countDocuments({ promoterId: sp.id, endsAt: { $gte: toDay(storeToday()) } })) >= MAX_PERIODS) throw new HttpError(409, `${MAX_PERIODS} periods at most`, 'TOO_MANY');
  const row = await TeamUnavailability.create({ promoterId: sp.id, startsAt: from, endsAt: to, ...(b.note && { note: b.note }) });
  audit('team.unavailability_added', { actorId: sp.id, id: String(row._id), startsAt: b.startsAt, endsAt: b.endsAt });
  return toMine(row.toObject());
}

/** The promoter takes a period back (only their own; 404 otherwise). */
export async function removeUnavailability(sp: Principal, id: string) {
  const row = await TeamUnavailability.findOneAndDelete({ _id: id, promoterId: sp.id }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  audit('team.unavailability_removed', { actorId: sp.id, id });
  return toMine(row);
}

/** Promoters who said they cannot work on some day of [from, to], with those periods (dates only, never the note). */
export async function unavailableDuring(from: Date, to: Date, promoterIds?: (string | Types.ObjectId)[]) {
  const rows = await TeamUnavailability.find({ ...overlapping(from, to), ...(promoterIds && { promoterId: { $in: promoterIds } }) }, { promoterId: 1, startsAt: 1, endsAt: 1 })
    .sort({ startsAt: 1 })
    .limit(1000)
    .lean();
  const by = new Map<string, { startsAt: string; endsAt: string }[]>();
  for (const r of rows) by.set(String(r.promoterId), [...(by.get(String(r.promoterId)) ?? []), { startsAt: dayString(r.startsAt), endsAt: dayString(r.endsAt) }]);
  return by;
}
