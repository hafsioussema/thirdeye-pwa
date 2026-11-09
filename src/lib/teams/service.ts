import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { levelAfterEvaluation, statsFromEvaluations } from '@/lib/career/evaluations';
import { createApplicationNotification } from '@/lib/notifications/service';
import { Campaign } from '@/models/Campaign';
import { CampaignSpace } from '@/models/CampaignSpace';
import { Evaluation } from '@/models/Evaluation';
import { JobOffer, OfferStatus } from '@/models/JobOffer';
import { NotificationType } from '@/models/Notification';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { Skill } from '@/models/Skill';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment, type TeamAssignmentDoc } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { DEFAULT_SHIFT, goalsOf, isWorkDay, type Shift, shiftOf, trimToWorkDays, WEEK_DAYS } from './attendance';
import { addDays, dayString, statusOf, toDay, today } from './days';
import type { EvaluationBody } from './evaluation-schemas';
import { notifyMission } from './notices';
import { unavailableDuring } from './unavailability';
import { TeamTimesheet } from '@/models/TeamTimesheet';
import type { BusyPromoter, FloorSpot, Planning, TeamMember } from './schemas';
import { weekDays, weekPlan as planWeek, weekStartOf } from './week';

/** How long finished assignments stay in "My team". */
const RECENT_DAYS = 14;

/**
 * THE scope rule of this module: a Project Manager only ever sees their own team.
 * Every query on assignments ANDs this in; the owner always comes from the principal, never from the request.
 */
export const scopeFor = (pm: Principal) => ({ projectManagerId: new Types.ObjectId(pm.id) });

/** Only hired, active Sales Promoters can join a team. Hiring stays with HR. */
export const ASSIGNABLE = { role: Role.SALES_PROMOTER, isActive: true };

/**
 * 409 `WEEK_APPROVED` when [from, to] has a day in a week whose hours this manager already approved for this promoter:
 * a new working day there would not be in the approved total. Reopen the week first.
 */
export async function assertWeeksOpen(projectManagerId: Types.ObjectId | string, promoterId: Types.ObjectId | string, from: Date, to: Date) {
  if (to < from) return;
  const sheet = await TeamTimesheet.findOne({ projectManagerId, promoterId, week: { $gte: toDay(weekStartOf(dayString(from))), $lte: to } }, { week: 1 }).lean();
  if (sheet) throw new HttpError(409, `The hours of the week of ${dayString(sheet.week)} are approved: reopen them first`, 'WEEK_APPROVED');
}

/** Assignments that keep a promoter busy on at least one day of [from, to]. Cancelled ones never do. */
export const busyDuring = (from: Date, to: Date) => ({ cancelledAt: null, startsAt: { $lte: to }, endsAt: { $gte: from } });

/**
 * Skill names per promoter, from their professional profile (what /profil saves), falling back to the older
 * `User.skills` list for accounts that never filled the profile in. Two queries whatever the number of people.
 */
async function skillsOf(people: { _id: Types.ObjectId; skills?: string[] }[]) {
  const profiles = await ProfessionalProfile.find({ userId: { $in: people.map((p) => p._id) } }, { userId: 1, skills: 1 }).lean();
  const ids = [...new Set(profiles.flatMap((p) => p.skills.map(String)))];
  const names = new Map((await Skill.find({ _id: { $in: ids }, isActive: true }, { name: 1 }).lean()).map((s) => [String(s._id), s.name]));
  const byUser = new Map(profiles.map((p) => [String(p.userId), p.skills.flatMap((id) => names.get(String(id)) ?? [])]));
  return new Map(people.map((p) => [String(p._id), byUser.get(String(p._id))?.length ? byUser.get(String(p._id))! : (p.skills ?? [])]));
}

/** Rows + their promoters in a few queries (no N+1). The phone is only shared while the assignment is current. */
export async function toMembers(rows: TeamAssignmentDoc[]): Promise<TeamMember[]> {
  const ids = [...new Set(rows.map((r) => String(r.promoterId)))];
  const people = await User.find({ _id: { $in: ids } }, { name: 1, skills: 1, phone: 1, isActive: 1 }).lean();
  const byId = new Map(people.map((p) => [String(p._id), p]));
  const skills = await skillsOf(people);
  const evaluations = new Map(
    (await Evaluation.find({ assignmentId: { $in: rows.map((r) => r._id) } }, { assignmentId: 1, rating: 1, attended: 1 }).lean()).map((e) => [String(e.assignmentId), e]),
  );
  // Days the promoter said they cannot come: nobody stands on the stand then, so the map and the planner see a gap.
  const absences = await TeamAbsence.find({ assignmentId: { $in: rows.map((r) => r._id) } }, { assignmentId: 1, day: 1 }).lean();
  const campaignIds = [...new Set(rows.flatMap((r) => (r.campaignId ? [String(r.campaignId)] : [])))];
  const campaigns = new Map(campaignIds.length ? (await Campaign.find({ _id: { $in: campaignIds } }, { name: 1 }).lean()).map((c) => [String(c._id), c.name]) : []);
  const now = today();
  return rows.flatMap((r) => {
    const p = byId.get(String(r.promoterId));
    if (!p) return [];
    const status = statusOf(r, now);
    const current = status === 'planned' || status === 'active';
    return [
      {
        id: String(r._id),
        status,
        startsAt: dayString(r.startsAt),
        endsAt: dayString(r.endsAt),
        storeName: r.storeName ?? null,
        location: r.location ? { lat: r.location.lat, lng: r.location.lng } : null,
        footprint: r.footprint?.length ? r.footprint.map(([lng, lat]) => [lng, lat] as [number, number]) : null,
        place: r.place ?? null,
        floorSpot: r.floorSpot ? { x: r.floorSpot.x, y: r.floorSpot.y } : null,
        shift: shiftOf(r),
        goals: goalsOf(r),
        ...(r.workDays?.length && { workDays: r.workDays }),
        absentDays: absences.filter((a) => String(a.assignmentId) === String(r._id)).map((a) => dayString(a.day)).sort(),
        promoter: { id: String(p._id), name: p.name, skills: skills.get(String(p._id)) ?? [], isActive: p.isActive, phone: current ? (p.phone ?? null) : null },
        evaluation: evaluations.has(String(r._id)) ? { rating: evaluations.get(String(r._id))!.rating, attended: evaluations.get(String(r._id))!.attended } : null,
        ...(r.campaignId && campaigns.has(String(r.campaignId)) && { campaign: { id: String(r.campaignId), name: campaigns.get(String(r.campaignId))! } }),
        ...(r.campaignSpaceId && { bookedStand: true }),
      },
    ];
  });
}

/** Planned, active and recently finished assignments of the caller's team, earliest first. */
export async function listMyTeam(pm: Principal) {
  const recent = { cancelledAt: null, endsAt: { $gte: addDays(today(), -RECENT_DAYS) } };
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), recent] }).sort({ startsAt: 1 }).limit(200).lean();
  return toMembers(rows);
}

/** Who can be added. With a period, promoters already busy on one of its days are left out. Minimal fields only. */
export async function listAvailablePromoters(q: { from?: string; to?: string }) {
  // Busy on a mission, or said they cannot work then.
  const busy = q.from && q.to
    ? [...(await TeamAssignment.distinct('promoterId', busyDuring(toDay(q.from), toDay(q.to)))), ...[...(await unavailableDuring(toDay(q.from), toDay(q.to))).keys()].map((id) => new Types.ObjectId(id))]
    : [];
  const people = await User.find({ $and: [ASSIGNABLE, { _id: { $nin: busy } }] }, { name: 1, skills: 1 }).sort({ name: 1 }).limit(100).lean();
  const skills = await skillsOf(people);
  return people.map((p) => ({ id: String(p._id), name: p.name, skills: skills.get(String(p._id)) ?? [] }));
}

/** 409 when the promoter has a mission (any team) or said they cannot work on a day of [from, to]. */
export async function assertFree(promoterId: string, from: Date, to: Date) {
  const clash = await TeamAssignment.findOne({ $and: [{ promoterId }, busyDuring(from, to)] }, { startsAt: 1, endsAt: 1 }).sort({ startsAt: 1 }).lean();
  if (clash) {
    throw new HttpError(409, `Promoter is already assigned from ${dayString(clash.startsAt)} to ${dayString(clash.endsAt)}`, 'ASSIGNMENT_CONFLICT');
  }
  const off = (await unavailableDuring(from, to, [promoterId])).get(promoterId)?.[0];
  if (off) throw new HttpError(409, `Promoter said they cannot work from ${off.startsAt} to ${off.endsAt}`, 'PROMOTER_UNAVAILABLE');
}

/**
 * The caller's current assignments on the same stand as `row`: same store, same pin, same place whatever its case
 * (as the store plan groups them). Use with `STAND_COLLATION`.
 */
const sameStand = (pm: Principal, row: Pick<TeamAssignmentDoc, 'storeName' | 'location' | 'place'>) => ({
  $and: [
    scopeFor(pm),
    { cancelledAt: null, endsAt: { $gte: today() } },
    { storeName: row.storeName, 'location.lat': row.location!.lat, 'location.lng': row.location!.lng, place: row.place ?? null },
  ],
});
const STAND_COLLATION = { locale: 'en', strength: 2 } as const;

/** A new promoter on a stand the PM already placed on the store plan stands at the same spot. */
async function spotOfStand(pm: Principal, row: Pick<TeamAssignmentDoc, 'storeName' | 'location' | 'place'>) {
  if (!row.storeName || !row.location) return undefined;
  const placed = await TeamAssignment.findOne({ $and: [sameStand(pm, row), { floorSpot: { $ne: null } }] }, { floorSpot: 1 }).collation(STAND_COLLATION).lean();
  return placed?.floorSpot ?? undefined;
}

/** A job offer's week days in the mission's words ("monday"...), or null for every day (none, unknown names or all seven). */
export function offerWorkDays(days: string[] | undefined | null): string[] | null {
  const set = new Set((days ?? []).map((d) => d.trim().toLowerCase()));
  const known = WEEK_DAYS.filter((d) => set.has(d));
  return known.length && known.length < 7 ? known : null;
}

/** The offer, campaign and booked stand a mission keeps when its days pass to someone else (replace, day swap). */
export const linkOf = (r: Pick<TeamAssignmentDoc, 'offerId' | 'campaignId' | 'campaignSpaceId'>) => ({
  ...(r.offerId && { offerId: r.offerId }),
  ...(r.campaignId && { campaignId: r.campaignId }),
  ...(r.campaignSpaceId && { campaignSpaceId: r.campaignSpaceId }),
});

/**
 * What a new mission is for, checked against the caller's own records: their open job offer for promoters (404
 * otherwise), its campaign, and a stand booked for that campaign and accepted by the hypermarket (404 otherwise), whose
 * booking covers every day of the mission (400). The booked stand gives the store and the stand's name; another store is
 * refused (400). Nothing when no offer is given.
 */
async function missionLink(pm: Principal, b: { offerId?: string; campaignSpaceId?: string; storeName?: string; place?: string }, startsAt: Date, endsAt: Date) {
  if (!b.offerId) return {};
  const offer = await JobOffer.findOne({ _id: b.offerId, ownerId: pm.id, targetRole: Role.SALES_PROMOTER, status: { $ne: OfferStatus.CLOSED } }, { campaignId: 1 }).lean();
  if (!offer) throw new HttpError(404, 'Offer not found');
  const link = { offerId: offer._id, ...(offer.campaignId && { campaignId: offer.campaignId }) };
  if (!b.campaignSpaceId) return { link };
  if (!offer.campaignId) throw new HttpError(400, 'campaignSpaceId: this offer has no campaign');
  const space = await CampaignSpace.findOne({ _id: b.campaignSpaceId, campaignId: offer.campaignId, status: 'accepted' }, { stand: 1, from: 1, to: 1 }).lean();
  if (!space) throw new HttpError(404, 'Booked stand not found');
  const [from, to] = [dayString(space.from), dayString(space.to)];
  if (dayString(startsAt) < from || dayString(endsAt) > to) throw new HttpError(400, `startsAt: the stand is booked from ${from} to ${to}`);
  if (b.storeName && b.storeName.trim().toLowerCase() !== space.stand.storeName.trim().toLowerCase()) throw new HttpError(400, `storeName: the booked stand is in ${space.stand.storeName}`);
  return { link: { ...link, campaignSpaceId: space._id }, where: { storeName: b.storeName ?? space.stand.storeName, place: b.place ?? space.stand.name } };
}

/** Adds a hired promoter to the caller's team. Refuses past starts, unknown promoters and overlapping periods. */
export async function assign(
  pm: Principal,
  b: {
    promoterId: string;
    startsAt: string;
    endsAt: string;
    storeName?: string;
    location?: { lat: number; lng: number };
    footprint?: [number, number][];
    place?: string;
    shift?: Shift;
    goals?: { sales?: number | null; contacts?: number | null };
    offerId?: string;
    campaignSpaceId?: string;
    workDays?: string[];
  },
) {
  const startsAt = toDay(b.startsAt);
  const endsAt = toDay(b.endsAt);
  if (startsAt < today()) throw new HttpError(400, 'startsAt: must be today or later');
  const { link, where } = await missionLink(pm, b, startsAt, endsAt);
  if (!(await User.exists({ $and: [{ _id: b.promoterId }, ASSIGNABLE] }))) throw new HttpError(404, 'Promoter not found');
  await assertFree(b.promoterId, startsAt, endsAt);
  await assertWeeksOpen(pm.id, b.promoterId, startsAt, endsAt);

  const { location, footprint, shift, goals } = b;
  const { storeName, place } = where ?? b;
  // Every day is the same as no work days at all.
  const workDays = b.workDays?.length && b.workDays.length < 7 ? b.workDays : undefined;
  if (workDays && (!isWorkDay({ workDays }, b.startsAt) || !isWorkDay({ workDays }, b.endsAt))) throw new HttpError(400, 'workDays: the first and last days must be work days');
  const floorSpot = await spotOfStand(pm, { storeName, location, place });
  const row = await TeamAssignment.create({ ...scopeFor(pm), promoterId: b.promoterId, startsAt, endsAt, storeName, location, footprint, place, floorSpot, shift, goals, workDays, ...link, createdBy: pm.id });
  // Two requests can pass assertFree at the same time: re-check after the insert and back out if another one landed.
  const raced = await TeamAssignment.exists({ $and: [{ _id: { $ne: row._id }, promoterId: b.promoterId }, busyDuring(startsAt, endsAt)] });
  if (raced) {
    await TeamAssignment.deleteOne({ _id: row._id });
    throw new HttpError(409, 'Promoter was just assigned for these days', 'ASSIGNMENT_CONFLICT');
  }
  audit('team.assigned', { actorId: pm.id, assignmentId: String(row._id), promoterId: b.promoterId });
  await notifyMission('assigned', row.toObject()).catch(() => {}); // a notice never undoes the assignment
  return (await toMembers([row.toObject()]))[0];
}

/**
 * Replaces a promoter who can't come: the new promoter takes the same store, pin, outline and place from `from` (today
 * by default) to the original last day; the original assignment stops the day before, or is cancelled when the
 * replacement starts on its first day. The new row is created first and removed again if the original can't be
 * changed, so a failed replacement changes nothing.
 */
export async function replace(pm: Principal, id: string, b: { promoterId: string; from?: string }) {
  const row = await TeamAssignment.findOne({ $and: [{ _id: id }, scopeFor(pm)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const now = today();
  const status = statusOf(row, now);
  if (status !== 'planned' && status !== 'active') throw new HttpError(409, 'Assignment is already over');
  const from = b.from ? toDay(b.from) : now < row.startsAt ? row.startsAt : now;
  if (from < now) throw new HttpError(400, 'from: must be today or later');
  if (from < row.startsAt || from > row.endsAt) throw new HttpError(400, 'from: must be within the assignment');
  if (b.promoterId === String(row.promoterId)) throw new HttpError(400, 'promoterId: must be another promoter');
  if (!(await User.exists({ $and: [{ _id: b.promoterId }, ASSIGNABLE] }))) throw new HttpError(404, 'Promoter not found');
  // With work days, the replacement starts on the first work day from then, and the original keeps up to its last one before.
  const rest = trimToWorkDays(row, dayString(from), dayString(row.endsAt));
  if (!rest) throw new HttpError(400, 'from: no working day left in the assignment');
  const start = toDay(rest.startsAt);
  await assertFree(b.promoterId, start, row.endsAt);
  await assertWeeksOpen(pm.id, b.promoterId, start, row.endsAt);

  const { storeName, location, footprint, place, floorSpot, shift, goals, workDays } = row;
  const next = await TeamAssignment.create({ ...scopeFor(pm), promoterId: b.promoterId, startsAt: start, endsAt: row.endsAt, storeName, location, footprint, place, floorSpot: floorSpot ?? undefined, shift: shift ?? undefined, goals: goals ?? undefined, workDays: workDays?.length ? workDays : undefined, ...linkOf(row), createdBy: pm.id });
  try {
    const raced = await TeamAssignment.exists({ $and: [{ _id: { $ne: next._id }, promoterId: b.promoterId }, busyDuring(start, row.endsAt)] });
    if (raced) throw new HttpError(409, 'Promoter was just assigned for these days', 'ASSIGNMENT_CONFLICT');
    // Only if nobody changed it meanwhile (ended, cancelled or replaced by another request).
    const kept = start > row.startsAt ? trimToWorkDays(row, dayString(row.startsAt), dayString(addDays(start, -1))) : null;
    const change = !kept ? { cancelledAt: new Date() } : { endsAt: toDay(kept.endsAt), ...(start <= now && { endedAt: new Date() }) };
    const done = await TeamAssignment.updateOne({ _id: id, cancelledAt: null, endedAt: null, endsAt: row.endsAt }, { $set: change });
    if (!done.modifiedCount) throw new HttpError(409, 'Assignment was just changed');
  } catch (e) {
    await TeamAssignment.deleteOne({ _id: next._id });
    throw e;
  }
  audit('team.assigned', { actorId: pm.id, assignmentId: String(next._id), promoterId: b.promoterId });
  audit('team.replaced', { actorId: pm.id, assignmentId: id, replacementId: String(next._id), from: dayString(start) });
  const original = (await TeamAssignment.findById(id).lean())!;
  await Promise.all([notifyMission('replaced', original, start), notifyMission('assigned', next.toObject())]).catch(() => {});
  const [replaced, replacement] = await toMembers([original, next.toObject()]);
  return { replaced, replacement };
}

/** A planned assignment is cancelled; an active one ends today. History is kept either way. */
export async function endAssignment(pm: Principal, id: string) {
  const row = await TeamAssignment.findOne({ $and: [{ _id: id }, scopeFor(pm)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found'); // someone else's row simply doesn't exist for this PM
  const now = today();
  const status = statusOf(row, now);
  if (status === 'planned') {
    await TeamAssignment.updateOne({ _id: id }, { $set: { cancelledAt: new Date() } });
    audit('team.cancelled', { actorId: pm.id, assignmentId: id });
  } else if (status === 'active') {
    await TeamAssignment.updateOne({ _id: id }, { $set: { endedAt: new Date(), endsAt: now } });
    audit('team.ended', { actorId: pm.id, assignmentId: id });
  } else {
    throw new HttpError(409, 'Assignment is already over');
  }
  const after = (await TeamAssignment.findById(id).lean())!;
  await notifyMission(status === 'planned' ? 'cancelled' : 'ended', after).catch(() => {});
  return (await toMembers([after]))[0];
}

/**
 * Changes an assignment: its days (the first one only before it starts; never in the past; no overlap with the
 * promoter's other assignments) and its stand in the same store (it takes the new stand's spot on the plan). Planned
 * or active assignments only.
 */
export async function updateAssignment(pm: Principal, id: string, b: { startsAt?: string; endsAt?: string; place?: string | null; shift?: Shift; goals?: { sales?: number | null; contacts?: number | null }; workDays?: string[] | null }) {
  const row = await TeamAssignment.findOne({ $and: [{ _id: id }, scopeFor(pm)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const now = today();
  const status = statusOf(row, now);
  if (status !== 'planned' && status !== 'active') throw new HttpError(409, 'Assignment is already over');
  const startsAt = b.startsAt ? toDay(b.startsAt) : row.startsAt;
  const endsAt = b.endsAt ? toDay(b.endsAt) : row.endsAt;
  if (+startsAt !== +row.startsAt) {
    if (status === 'active') throw new HttpError(400, 'startsAt: the assignment has already started');
    if (startsAt < now) throw new HttpError(400, 'startsAt: must be today or later');
  }
  if (+endsAt !== +row.endsAt && endsAt < now) throw new HttpError(400, 'endsAt: must be today or later');
  if (endsAt < startsAt) throw new HttpError(400, 'endsAt: must be on or after startsAt');
  // Week days worked: changed only before the mission starts (past days keep the days they were worked).
  if (b.workDays !== undefined && status === 'active') throw new HttpError(400, 'workDays: the assignment has already started');
  const days = { workDays: b.workDays !== undefined ? b.workDays : row.workDays };
  if (!isWorkDay(days, dayString(startsAt)) || !isWorkDay(days, dayString(endsAt))) throw new HttpError(400, 'workDays: the first and last days must be work days');
  const others = (from: Date, to: Date) => ({ $and: [{ _id: { $ne: row._id }, promoterId: row.promoterId }, busyDuring(from, to)] });
  const clash = await TeamAssignment.findOne(others(startsAt, endsAt), { startsAt: 1, endsAt: 1 }).lean();
  if (clash) throw new HttpError(409, `Promoter is already assigned from ${dayString(clash.startsAt)} to ${dayString(clash.endsAt)}`, 'ASSIGNMENT_CONFLICT');
  // A period they said they cannot work never covers a day of their mission, so any one met here is on a new day.
  const off = (await unavailableDuring(startsAt, endsAt, [row.promoterId])).get(String(row.promoterId))?.[0];
  if (off) throw new HttpError(409, `Promoter said they cannot work from ${off.startsAt} to ${off.endsAt}`, 'PROMOTER_UNAVAILABLE');
  // Only the days it gains: its own days already in an approved week stay as they are.
  await assertWeeksOpen(row.projectManagerId, row.promoterId, startsAt, addDays(row.startsAt, -1));
  await assertWeeksOpen(row.projectManagerId, row.promoterId, addDays(row.endsAt, 1), endsAt);

  const set: Record<string, unknown> = { startsAt, endsAt, ...(b.shift && { shift: b.shift }), ...(b.goals && { goals: { sales: b.goals.sales ?? null, contacts: b.goals.contacts ?? null } }) };
  const unset: Record<string, 1> = {};
  if (b.workDays !== undefined) {
    if (b.workDays?.length && b.workDays.length < 7) set.workDays = b.workDays;
    else unset.workDays = 1;
  }
  if (b.place !== undefined && (b.place ?? '') !== (row.place ?? '')) {
    if (b.place) set.place = b.place;
    else unset.place = 1;
    // On the new stand, it stands where that stand is on the plan (or is placed from its name).
    const spot = await spotOfStand(pm, { storeName: row.storeName, location: row.location, place: b.place ?? undefined });
    if (spot) set.floorSpot = spot;
    else unset.floorSpot = 1;
  }
  const done = await TeamAssignment.updateOne({ $and: [{ _id: id }, scopeFor(pm), { cancelledAt: null, endedAt: null }] }, { $set: set, ...(Object.keys(unset).length && { $unset: unset }) });
  if (!done.matchedCount) throw new HttpError(409, 'Assignment was just changed');
  // Another request may have given the promoter overlapping days meanwhile: put the old days back.
  if (await TeamAssignment.exists(others(startsAt, endsAt))) {
    await TeamAssignment.updateOne({ _id: id }, { $set: { startsAt: row.startsAt, endsAt: row.endsAt } });
    throw new HttpError(409, 'Promoter was just assigned for these days', 'ASSIGNMENT_CONFLICT');
  }
  audit('team.assignment_changed', { actorId: pm.id, assignmentId: id, fields: Object.keys(b) });
  const after = (await TeamAssignment.findById(id).lean())!;
  await notifyMission('changed', after).catch(() => {});
  return (await toMembers([after]))[0];
}

/**
 * The week planner: who works each day of the week of `start` (Monday to Sunday) and the stores needing cover. Reads a
 * wider window than the week so a gap (someone before, someone after) is seen at its edges.
 */
export async function weekPlan(pm: Principal, start: string) {
  const days = weekDays(weekStartOf(start));
  const from = toDay(days[0]);
  const to = toDay(days[6]);
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), { cancelledAt: null, startsAt: { $lte: addDays(to, 60) }, endsAt: { $gte: addDays(from, -60) } }] })
    .sort({ startsAt: 1 })
    .limit(500)
    .lean();
  return { start: days[0], days: planWeek(await toMembers(rows), days[0], dayString(today())) };
}

/**
 * Promoters who could join a team but are busy on some day of [from, to] (on a mission, or they said they cannot work
 * then), with the periods that clash: the "Add promoter" sheet names the conflict before the PM submits. Only the dates: no store and no manager of another team.
 */
export async function listBusyPromoters(q: { from: string; to: string }): Promise<BusyPromoter[]> {
  const [clashes, off] = await Promise.all([
    TeamAssignment.find(busyDuring(toDay(q.from), toDay(q.to)), { promoterId: 1, startsAt: 1, endsAt: 1 }).sort({ startsAt: 1 }).limit(500).lean(),
    unavailableDuring(toDay(q.from), toDay(q.to)),
  ]);
  const ids = new Set([...clashes.map((c) => String(c.promoterId)), ...off.keys()]);
  const people = await User.find({ $and: [ASSIGNABLE, { _id: { $in: [...ids] } }] }, { name: 1, skills: 1 }).sort({ name: 1 }).lean();
  const skills = await skillsOf(people);
  return people.map((p) => ({
    id: String(p._id),
    name: p.name,
    skills: skills.get(String(p._id)) ?? [],
    busy: clashes.filter((c) => String(c.promoterId) === String(p._id)).map((c) => ({ startsAt: dayString(c.startsAt), endsAt: dayString(c.endsAt) })),
    ...(off.has(String(p._id)) && { unavailable: off.get(String(p._id)) }),
  }));
}

/**
 * Plannings the PM can reuse when adding promoters: their own job offers for promoters that are not over or closed
 * (dates and daily hours, set for a brand's campaign), with the campaign's name when the offer belongs to one.
 */
export async function listPlannings(pm: Principal): Promise<Planning[]> {
  const offers = await JobOffer.find(
    { ownerId: pm.id, targetRole: Role.SALES_PROMOTER, status: { $ne: OfferStatus.CLOSED }, endDate: { $gte: today() } },
    { title: 1, startDate: 1, endDate: 1, schedule: 1, campaignId: 1 },
  )
    .sort({ startDate: 1 })
    .limit(50)
    .lean();
  const campaignIds = offers.flatMap((o) => (o.campaignId ? [o.campaignId] : []));
  const [names, spaces] = await Promise.all([
    Campaign.find({ _id: { $in: campaignIds } }, { name: 1 }).lean(),
    // The stands booked for those campaigns and accepted by the hypermarket, not over yet: where the promoters go.
    CampaignSpace.find({ campaignId: { $in: campaignIds }, status: 'accepted', to: { $gte: today() } }, { campaignId: 1, stand: 1, from: 1, to: 1 }).sort({ from: 1 }).limit(200).lean(),
  ]);
  const campaigns = new Map(names.map((c) => [String(c._id), c.name]));
  const standsOf = (id: string) =>
    spaces.filter((x) => String(x.campaignId) === id).map((x) => ({ id: String(x._id), name: x.stand.name, storeName: x.stand.storeName, city: x.stand.city, from: dayString(x.from), to: dayString(x.to) }));
  return offers.map((o) => ({
    id: String(o._id),
    title: o.title,
    campaign: o.campaignId ? (campaigns.get(String(o.campaignId)) ?? null) : null,
    campaignId: o.campaignId ? String(o.campaignId) : null,
    workDays: offerWorkDays(o.schedule?.days),
    stands: o.campaignId ? standsOf(String(o.campaignId)) : [],
    startsAt: dayString(new Date(o.startDate)),
    endsAt: dayString(new Date(o.endDate)),
    shift: o.schedule.to > o.schedule.from ? { from: o.schedule.from, to: o.schedule.to } : { ...DEFAULT_SHIFT },
  }));
}

/**
 * A stand of the shared catalog was renamed: the caller's current assignments on it follow the new name (any
 * spelling of the old one). Other PMs' teams are never touched. Returns how many moved.
 */
export async function renameStandPlace(pm: Principal, store: { name: string; location: { lat: number; lng: number } }, from: string, to: string) {
  const res = await TeamAssignment.updateMany(
    { $and: [scopeFor(pm), { cancelledAt: null, endsAt: { $gte: today() } }, { storeName: store.name, 'location.lat': store.location.lat, 'location.lng': store.location.lng, place: from }] },
    { $set: { place: to } },
  ).collation(STAND_COLLATION);
  if (res.modifiedCount) audit('team.stand_renamed', { actorId: pm.id, assignments: res.modifiedCount });
  return res.modifiedCount;
}

/**
 * Places a stand on the 3D store plan (S4-7), or (null) lets the plan place it from its name again. A stand is shared:
 * every current assignment of the caller on the same store, pin and place moves with it.
 */
export async function setSpot(pm: Principal, id: string, spot: FloorSpot | null) {
  const row = await TeamAssignment.findOne({ $and: [{ _id: id }, scopeFor(pm)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const status = statusOf(row, today());
  if (status !== 'planned' && status !== 'active') throw new HttpError(409, 'Assignment is already over');
  if (!row.storeName || !row.location) throw new HttpError(409, 'Assignment has no store on the map');
  const ids = (await TeamAssignment.find(sameStand(pm, row), { _id: 1 }).collation(STAND_COLLATION).lean()).map((r) => r._id);
  await TeamAssignment.updateMany({ $and: [{ _id: { $in: ids } }, scopeFor(pm)] }, spot ? { $set: { floorSpot: spot } } : { $unset: { floorSpot: 1 } });
  audit('team.stand_placed', { actorId: pm.id, assignmentId: id, assignments: ids.length, cleared: !spot });
  return toMembers(await TeamAssignment.find({ _id: { $in: ids } }).sort({ startsAt: 1 }).lean());
}

/**
 * The PM evaluates a promoter once their assignment is over (finished, or ended early after at least one day): one
 * evaluation per assignment. The promoter's stats are then recomputed from all their evaluations, and their level
 * follows (CAREER_RULES): this is how a field agent moves from Beginner to Confirmed and Senior.
 */
export async function evaluateAssignment(pm: Principal, id: string, body: EvaluationBody) {
  const row = await TeamAssignment.findOne({ $and: [{ _id: id }, scopeFor(pm)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const status = statusOf(row);
  if (status !== 'finished' && status !== 'ended') throw new HttpError(409, 'Assignment is not over yet', 'NOT_OVER');

  let created;
  try {
    created = await Evaluation.create({ ...body, assignmentId: row._id, projectManagerId: pm.id, promoterId: row.promoterId });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, 'Assignment already evaluated', 'ALREADY_EVALUATED');
    throw e;
  }

  const all = await Evaluation.find({ promoterId: row.promoterId }, { rating: 1, attended: 1, onTime: 1, incidents: 1, hours: 1 }).lean();
  const stats = statsFromEvaluations(all);
  const profile = (await ProfessionalProfile.findOne({ userId: row.promoterId }).lean()) ?? (await ProfessionalProfile.create({ userId: row.promoterId })).toObject();
  const careerLevel = levelAfterEvaluation(stats, profile.careerLevel);
  await ProfessionalProfile.updateOne(
    { _id: profile._id },
    { $set: { careerLevel, 'stats.missions': stats.missions, 'stats.hours': stats.hours, 'stats.ratingAvg': stats.ratingAvg, 'stats.ratingCount': stats.ratingCount, 'stats.reliability': stats.reliability } },
  );
  audit('team.evaluated', { actorId: pm.id, assignmentId: id, promoterId: String(row.promoterId), rating: body.rating, careerLevel });
  if (careerLevel !== profile.careerLevel) audit('career.level_changed', { userId: String(row.promoterId), from: profile.careerLevel, to: careerLevel });
  await notifyEvaluation(pm, row, created, profile.careerLevel, careerLevel);

  return {
    id: String(created._id),
    assignmentId: id,
    rating: created.rating,
    attended: created.attended,
    onTime: created.onTime,
    incidents: created.incidents,
    hours: created.hours,
    comment: created.comment ?? null,
    promoter: { id: String(row.promoterId), careerLevel, stats },
  };
}

const LEVEL_NAMES: Record<string, string> = { BEGINNER: 'Beginner', CONFIRMED: 'Confirmed', SENIOR: 'Senior', PROJECT_MANAGER: 'Project manager' };

/** Tells the promoter (in English, like their area) that they were evaluated, and when their level changed. */
async function notifyEvaluation(
  pm: Principal,
  row: TeamAssignmentDoc,
  evaluation: { _id: Types.ObjectId; rating: number; attended: boolean },
  before: string,
  after: string,
) {
  const author = (await User.findById(pm.id, { name: 1 }).lean())?.name ?? 'Your project manager';
  const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const days = dayString(row.startsAt) === dayString(row.endsAt) ? `of ${day(row.startsAt)}` : `from ${day(row.startsAt)} to ${day(row.endsAt)}`;
  const mission = `${row.storeName ? `at ${row.storeName} ` : ''}${days}`;
  const level = after !== before ? ` Your level goes from ${LEVEL_NAMES[before] ?? before} to ${LEVEL_NAMES[after] ?? after}.` : '';
  await createApplicationNotification({
    userId: String(row.promoterId),
    applicationId: String(evaluation._id),
    type: NotificationType.EVALUATION_RECEIVED,
    title: evaluation.attended ? `New rating: ${evaluation.rating}/5` : 'Absence noted on a mission',
    message: (evaluation.attended
      ? `${author} rated your mission ${mission} ${evaluation.rating}/5.`
      : `${author} noted you were absent from your mission ${mission}.`) + level,
    link: '/app/profil',
  });
}
