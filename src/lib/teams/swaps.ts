import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { NotificationType } from '@/models/Notification';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment, type TeamAssignmentDoc } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { OPEN_SWAP, TeamSwap, type TeamSwapDoc } from '@/models/TeamSwap';
import { TeamUnavailability } from '@/models/TeamUnavailability';
import { User } from '@/models/User';
import { isWorkDay, minutesOf, shiftOf, storeClock, storeToday, trimToWorkDays } from './attendance';
import { addDays, dayString, toDay } from './days';
import { noticeId, sendNotice } from './notices';
import type { Swap, SwapBody } from './schemas';
import { ASSIGNABLE, assertFree, assertWeeksOpen, busyDuring, linkOf, scopeFor } from './service';

/** How far back the lists go. */
const SHOWN_DAYS = 14;

const shortDay = (d: Date | string) => new Date(typeof d === 'string' ? `${d}T00:00:00Z` : d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const where = (r: Pick<TeamAssignmentDoc, 'storeName' | 'place'>) => [r.storeName, r.place].filter(Boolean).join(', ') || 'the stand';

/** Whether the day of a mission can no longer be handed over: a past day, or today once the shift is over. */
export function swapDayOver(day: string, shift: { to: string }, now = new Date()) {
  const clock = storeClock(now);
  return day < clock.day || (day === clock.day && clock.minutes >= minutesOf(shift.to));
}

/**
 * Open requests that stopped making sense become `expired`: the day is over, or it is no longer in the asker's
 * mission (the manager cancelled, shortened, ended or replaced it). Run before reading or acting on requests, so
 * nobody is asked to answer or approve something that can only fail.
 */
async function expireStale(filter: Record<string, unknown>) {
  const open = await TeamSwap.find({ $and: [filter, { status: { $in: OPEN_SWAP } }] }, { assignmentId: 1, day: 1 }).limit(200).lean();
  if (!open.length) return;
  const missions = new Map((await TeamAssignment.find({ _id: { $in: open.map((x) => x.assignmentId) } }, { startsAt: 1, endsAt: 1, cancelledAt: 1, shift: 1 }).lean()).map((m) => [String(m._id), m]));
  const stale = open.filter((x) => {
    const m = missions.get(String(x.assignmentId));
    return !m || m.cancelledAt || x.day < m.startsAt || x.day > m.endsAt || swapDayOver(dayString(x.day), shiftOf(m));
  });
  if (stale.length) await TeamSwap.updateMany({ _id: { $in: stale.map((x) => x._id) }, status: { $in: OPEN_SWAP } }, { $set: { status: 'expired', decidedAt: new Date() } });
}

/** 409 `EXPIRED` when the request is (now) expired. */
async function assertNotExpired(id: string) {
  await expireStale({ _id: new Types.ObjectId(id) });
  if (await TeamSwap.exists({ _id: id, status: 'expired' })) throw new HttpError(409, 'This request is no longer possible', 'EXPIRED');
}

/** Swaps with the people's names and the mission's store and hours, in three queries. */
async function toSwaps(rows: TeamSwapDoc[]): Promise<Swap[]> {
  const [people, missions] = await Promise.all([
    User.find({ _id: { $in: rows.flatMap((r) => [r.fromId, r.toId]) } }, { name: 1 }).lean(),
    TeamAssignment.find({ _id: { $in: rows.map((r) => r.assignmentId) } }, { storeName: 1, place: 1, shift: 1 }).lean(),
  ]);
  const name = new Map(people.map((u) => [String(u._id), u.name]));
  const mission = new Map(missions.map((m) => [String(m._id), m]));
  return rows.map((r) => {
    const m = mission.get(String(r.assignmentId));
    return {
      id: String(r._id),
      day: dayString(r.day),
      status: r.status,
      note: r.note ?? null,
      from: { id: String(r.fromId), name: name.get(String(r.fromId)) ?? '' },
      to: { id: String(r.toId), name: name.get(String(r.toId)) ?? '' },
      storeName: m?.storeName ?? null,
      place: m?.place ?? null,
      shift: shiftOf(m ?? {}),
      askedAt: r.createdAt.toISOString(),
    };
  });
}

/** The promoter's own mission covering `day` (today or later, not checked in yet), or the reason it can't be handed over. */
async function ownDay(sp: Principal, assignmentId: string, day: string) {
  const row = await TeamAssignment.findOne({ _id: assignmentId, promoterId: sp.id, cancelledAt: null }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  if (day < storeToday()) throw new HttpError(400, 'day: must be today or later');
  if (day < dayString(row.startsAt) || day > dayString(row.endsAt) || !isWorkDay(row, day)) throw new HttpError(400, 'day: must be a working day of the mission');
  if (swapDayOver(day, shiftOf(row))) throw new HttpError(409, "That day's shift is over", 'DAY_OVER');
  if (await TeamCheckIn.exists({ assignmentId: row._id, day: toDay(day) })) throw new HttpError(409, 'Already checked in that day', 'ALREADY_CHECKED_IN');
  return row;
}

/**
 * Colleagues who could take the day: promoters of the same project manager's team (current or recent missions),
 * active, without a mission or a period they cannot work that day. Names only.
 */
export async function swapColleagues(sp: Principal, assignmentId: string, day: string) {
  const row = await ownDay(sp, assignmentId, day);
  const d = toDay(day);
  const [team, busy, off, taking] = await Promise.all([
    TeamAssignment.distinct('promoterId', { projectManagerId: row.projectManagerId, cancelledAt: null, endsAt: { $gte: addDays(d, -60) } }),
    TeamAssignment.distinct('promoterId', busyDuring(d, d)),
    TeamUnavailability.distinct('promoterId', { startsAt: { $lte: d }, endsAt: { $gte: d } }),
    // Already agreed to take someone else's day then.
    TeamSwap.distinct('toId', { day: d, status: 'accepted' }),
  ]);
  const out = new Set([...busy, ...off, ...taking, sp.id].map(String));
  const people = await User.find({ $and: [ASSIGNABLE, { _id: { $in: team.filter((id) => !out.has(String(id))) } }] }, { name: 1 }).sort({ name: 1 }).limit(50).lean();
  return people.map((p) => ({ id: String(p._id), name: p.name }));
}

/** The promoter asks a colleague of the same team to take one day of their mission. The colleague is told. */
export async function askSwap(sp: Principal, b: SwapBody) {
  const row = await ownDay(sp, b.assignmentId, b.day);
  if (!(await swapColleagues(sp, b.assignmentId, b.day)).some((c) => c.id === b.toId)) throw new HttpError(409, 'This colleague cannot take that day', 'NOT_FREE');
  let swap;
  try {
    swap = await TeamSwap.create({ assignmentId: row._id, projectManagerId: row.projectManagerId, fromId: sp.id, toId: b.toId, day: toDay(b.day), ...(b.note && { note: b.note }) });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, 'You already asked someone for that day', 'ALREADY_ASKED');
    throw e;
  }
  audit('team.swap_asked', { actorId: sp.id, swapId: String(swap._id), toId: b.toId, day: b.day });
  const name = (await User.findById(sp.id, { name: 1 }).lean())?.name ?? 'A colleague';
  const shift = shiftOf(row);
  await sendNotice(b.toId, noticeId('swap-asked', String(swap._id)), NotificationType.SWAP_REQUEST, {
    title: `${name} asks you to take their day on ${shortDay(b.day)}`,
    message: `${where(row)}, ${shift.from} to ${shift.to}.${b.note ? ` "${b.note}"` : ''} Answer on your Missions page.`,
    link: '/app/missions#swaps',
  }).catch(() => {});
  return (await toSwaps([swap.toObject()]))[0];
}

/** The promoter's swaps of the last two weeks and the coming days: the ones they asked and the ones asked to them. */
export async function mySwaps(sp: Principal) {
  const since = addDays(toDay(storeToday()), -SHOWN_DAYS);
  await expireStale({ $or: [{ fromId: sp.id }, { toId: sp.id }] });
  const rows = await TeamSwap.find({ $or: [{ fromId: sp.id }, { toId: sp.id }], day: { $gte: since } }).sort({ day: 1 }).limit(100).lean();
  const all = await toSwaps(rows);
  return { sent: all.filter((s) => s.from.id === sp.id), received: all.filter((s) => s.to.id === sp.id) };
}

/**
 * The colleague accepts (the project manager is asked to approve) or declines (the asker is told). Accepting only
 * while free that day (no mission, no day they can't work, no other day swap taken then: 409 `BUSY`). Once accepted,
 * they can still withdraw (decline) until the manager decides.
 */
export async function answerSwap(sp: Principal, id: string, accept: boolean) {
  await assertNotExpired(id);
  if (accept) {
    const asked = await TeamSwap.findOne({ _id: id, toId: sp.id, status: 'asked' }, { day: 1 }).lean();
    if (asked) {
      const [busy, off, taking] = await Promise.all([
        TeamAssignment.exists({ $and: [{ promoterId: sp.id }, busyDuring(asked.day, asked.day)] }),
        TeamUnavailability.exists({ promoterId: sp.id, startsAt: { $lte: asked.day }, endsAt: { $gte: asked.day } }),
        TeamSwap.exists({ _id: { $ne: asked._id }, toId: sp.id, day: asked.day, status: 'accepted' }),
      ]);
      if (busy || off || taking) throw new HttpError(409, 'You are not free that day', 'BUSY');
    }
  }
  const swap = await TeamSwap.findOneAndUpdate(
    { _id: id, toId: sp.id, status: { $in: accept ? ['asked'] : OPEN_SWAP } },
    { $set: { status: accept ? 'accepted' : 'declined', answeredAt: new Date() } },
    { returnDocument: 'before' },
  ).lean();
  if (!swap) {
    if (await TeamSwap.exists({ _id: id, toId: sp.id })) throw new HttpError(409, 'Already answered', 'ALREADY_ANSWERED');
    throw new HttpError(404, 'Not Found');
  }
  const withdrawn = swap.status === 'accepted';
  audit(accept ? 'team.swap_accepted' : withdrawn ? 'team.swap_withdrawn' : 'team.swap_declined', { actorId: sp.id, swapId: id });
  const [view] = await toSwaps([{ ...swap, status: accept ? 'accepted' : 'declined' }]);
  if (accept) {
    await sendNotice(swap.projectManagerId, noticeId('swap-accepted', id), NotificationType.SWAP_REQUEST, {
      title: `Day swap to approve: ${view.from.name} to ${view.to.name}`,
      message: `${view.to.name} agreed to take ${view.from.name}'s day on ${shortDay(swap.day)} (${[view.storeName, view.place].filter(Boolean).join(', ') || 'their stand'}). Approve or refuse it.`,
      link: '/app/teams/week#swaps',
    }).catch(() => {});
  }
  await sendNotice(swap.fromId, noticeId('swap-answer', id, withdrawn ? 'withdrawn' : ''), NotificationType.SWAP_REQUEST, {
    title: accept ? `${view.to.name} agreed to take your day on ${shortDay(swap.day)}` : `${view.to.name} cannot take your day on ${shortDay(swap.day)}`,
    message: accept ? 'Your project manager now approves it. Until then, the day is still yours.' : 'Ask another colleague, or tell your project manager you cannot come.',
    link: '/app/missions#swaps',
  }).catch(() => {});
  return view;
}

/** The asker takes the request back while nobody decided yet. */
export async function cancelSwap(sp: Principal, id: string) {
  const swap = await TeamSwap.findOneAndUpdate({ _id: id, fromId: sp.id, status: { $in: OPEN_SWAP } }, { $set: { status: 'cancelled' } }, { returnDocument: 'after' }).lean();
  if (!swap) {
    if (await TeamSwap.exists({ _id: id, fromId: sp.id })) throw new HttpError(409, 'Already decided', 'ALREADY_DECIDED');
    throw new HttpError(404, 'Not Found');
  }
  audit('team.swap_cancelled', { actorId: sp.id, swapId: id });
  return (await toSwaps([swap]))[0];
}

/** Swaps of the caller's team: waiting for them first, then the last two weeks' decisions. */
export async function teamSwaps(pm: Principal) {
  const since = addDays(toDay(storeToday()), -SHOWN_DAYS);
  await expireStale(scopeFor(pm));
  const rows = await TeamSwap.find({ $and: [scopeFor(pm), { day: { $gte: since }, status: { $in: ['accepted', 'approved', 'refused', 'expired'] } }] }).sort({ day: 1 }).limit(100).lean();
  const all = await toSwaps(rows);
  return { waiting: all.filter((s) => s.status === 'accepted'), decided: all.filter((s) => s.status !== 'accepted').reverse() };
}

/**
 * Takes `day` out of the asker's mission: cancelled when it was its only day, shortened at an end, or split in two
 * around it (the second part a new row with the same stand, hours and goals, which takes the later days' absences and
 * open swap requests). Returns a function that puts it back.
 */
async function takeOut(row: TeamAssignmentDoc, d: Date) {
  // With work days, the parts left are narrowed to their work days; a part with none is not kept.
  const before = trimToWorkDays(row, dayString(row.startsAt), dayString(addDays(d, -1)));
  const later = trimToWorkDays(row, dayString(addDays(d, 1)), dayString(row.endsAt));
  const first = !before;
  const last = !later;
  if (first && last) {
    await TeamAssignment.updateOne({ _id: row._id }, { $set: { cancelledAt: new Date() } });
    return () => TeamAssignment.updateOne({ _id: row._id }, { $set: { cancelledAt: null } });
  }
  if (first || last) {
    await TeamAssignment.updateOne({ _id: row._id }, { $set: first ? { startsAt: toDay(later!.startsAt) } : { endsAt: toDay(before!.endsAt) } });
    return () => TeamAssignment.updateOne({ _id: row._id }, { $set: { startsAt: row.startsAt, endsAt: row.endsAt } });
  }
  const { _id, createdAt, updatedAt, ...rest } = row;
  void createdAt;
  void updatedAt;
  const after = await TeamAssignment.create({ ...rest, startsAt: toDay(later!.startsAt), endsAt: row.endsAt });
  await TeamAssignment.updateOne({ _id }, { $set: { endsAt: toDay(before!.endsAt) } });
  // The later days keep their reported absences and their open swap requests (approved later on the new part).
  const laterDays = { assignmentId: _id, day: { $gt: d } };
  await TeamAbsence.updateMany(laterDays, { $set: { assignmentId: after._id } });
  await TeamSwap.updateMany({ ...laterDays, status: { $in: OPEN_SWAP } }, { $set: { assignmentId: after._id } });
  return async () => {
    await TeamAbsence.updateMany({ assignmentId: after._id }, { $set: { assignmentId: _id } });
    await TeamSwap.updateMany({ assignmentId: after._id, status: { $in: OPEN_SWAP } }, { $set: { assignmentId: _id } });
    await TeamAssignment.deleteOne({ _id: after._id });
    await TeamAssignment.updateOne({ _id }, { $set: { endsAt: row.endsAt } });
  };
}

/**
 * The project manager approves an accepted swap (the colleague gets a one-day mission on the same stand, hours and
 * goals; the day leaves the asker's mission) or refuses it. Checked again at that moment: the day is not over, the
 * asker did not check in, the colleague is still free. Both promoters are told.
 */
export async function decideSwap(pm: Principal, id: string, approve: boolean) {
  if (!(await TeamSwap.exists({ $and: [scopeFor(pm), { _id: id }] }))) throw new HttpError(404, 'Not Found');
  await assertNotExpired(id);
  const swap = (await TeamSwap.findById(id).lean())!;
  if (swap.status !== 'accepted') throw new HttpError(409, swap.status === 'asked' ? 'The colleague has not answered yet' : 'Already decided', 'NOT_WAITING');
  const day = dayString(swap.day);
  let newAssignmentId: Types.ObjectId | undefined;
  if (approve) {
    const row = await TeamAssignment.findOne({ _id: swap.assignmentId, cancelledAt: null, startsAt: { $lte: swap.day }, endsAt: { $gte: swap.day } }).lean();
    if (!row) throw new HttpError(409, 'That day is no longer in the mission', 'MISSION_CHANGED');
    if (swapDayOver(day, shiftOf(row))) throw new HttpError(409, 'That day is over', 'DAY_OVER');
    if (await TeamCheckIn.exists({ assignmentId: row._id, day: swap.day })) throw new HttpError(409, 'The promoter already checked in that day', 'ALREADY_CHECKED_IN');
    await assertFree(String(swap.toId), swap.day, swap.day);
    await assertWeeksOpen(pm.id, swap.toId, swap.day, swap.day);
    const putBack = await takeOut(row, swap.day);
    try {
      const { storeName, location, footprint, place, floorSpot, shift, goals } = row;
      const next = await TeamAssignment.create({
        ...scopeFor(pm), promoterId: swap.toId, startsAt: swap.day, endsAt: swap.day, storeName, location, footprint, place,
        floorSpot: floorSpot ?? undefined, shift: shift ?? undefined, goals: goals ?? undefined, ...linkOf(row), createdBy: pm.id,
      });
      newAssignmentId = next._id;
      // Another manager gave the colleague that day at the same moment: theirs wins.
      if (await TeamAssignment.exists({ $and: [{ _id: { $ne: next._id }, promoterId: swap.toId }, busyDuring(swap.day, swap.day)] })) {
        await TeamAssignment.deleteOne({ _id: next._id });
        throw new HttpError(409, 'The colleague was just given that day elsewhere', 'ASSIGNMENT_CONFLICT');
      }
      // Two decisions at once: only one goes through.
      const done = await TeamSwap.updateOne({ _id: id, status: 'accepted' }, { $set: { status: 'approved', decidedAt: new Date(), newAssignmentId } });
      if (!done.modifiedCount) {
        await TeamAssignment.deleteOne({ _id: next._id });
        throw new HttpError(409, 'Already decided', 'NOT_WAITING');
      }
    } catch (e) {
      await putBack();
      throw e;
    }
    await TeamAbsence.deleteOne({ assignmentId: row._id, day: swap.day });
  } else {
    const done = await TeamSwap.updateOne({ _id: id, status: 'accepted' }, { $set: { status: 'refused', decidedAt: new Date() } });
    if (!done.modifiedCount) throw new HttpError(409, 'Already decided', 'NOT_WAITING');
  }
  audit(approve ? 'team.swap_approved' : 'team.swap_refused', { actorId: pm.id, swapId: id, ...(newAssignmentId && { assignmentId: String(newAssignmentId) }) });
  const [view] = await toSwaps([(await TeamSwap.findById(id).lean())!]);
  const place = [view.storeName, view.place].filter(Boolean).join(', ') || 'the stand';
  await Promise.all([
    sendNotice(swap.fromId, noticeId('swap-decided', id, 'from'), NotificationType.SWAP_REQUEST, {
      title: approve ? `Day swap approved: ${view.to.name} works on ${shortDay(day)}` : `Day swap refused for ${shortDay(day)}`,
      message: approve ? `You no longer work on ${shortDay(day)} at ${place}.` : `The day stays yours at ${place}. Call your project manager if you cannot come.`,
      link: '/app/missions',
    }),
    sendNotice(swap.toId, noticeId('swap-decided', id, 'to'), NotificationType.SWAP_REQUEST, {
      title: approve ? `You work on ${shortDay(day)} at ${place}` : `Day swap refused for ${shortDay(day)}`,
      message: approve ? `${view.from.name}'s day is now yours, from ${view.shift.from} to ${view.shift.to}.` : `${view.from.name} keeps their day.`,
      link: '/app/missions',
    }),
  ]).catch(() => {});
  return view;
}

