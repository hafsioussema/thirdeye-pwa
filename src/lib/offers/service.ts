import { Types, type QueryFilter } from 'mongoose';
import { audit } from '@/lib/auth/audit';
import type { Principal } from '@/lib/auth/principal';
import { Role } from '@/lib/auth/roles';
import { CareerLevelKey } from '@/lib/career/levels';
import { emit } from '@/lib/events/bus';
import { HttpError } from '@/lib/http/errors';
import { JobOffer, OfferStatus, type JobOfferDoc, type OfferTargetRole } from '@/models/JobOffer';
import { Skill } from '@/models/Skill';

type OfferFields = {
  title: string;
  description: string;
  headcount: number;
  city: string;
  location?: { type: 'Point'; coordinates: [number, number] };
  startDate: Date;
  endDate: Date;
  schedule: { days: string[]; from: string; to: string };
  payCents: number;
  payUnit: 'HOUR' | 'DAY' | 'MISSION';
  requiredSkills: string[];
  minLevel: CareerLevelKey;
  campaignId?: string | null;
};

type OfferPatch = Partial<OfferFields>;

function targetRoleFor(actor: Principal): OfferTargetRole {
  if (actor.role === Role.PROJECT_MANAGER) return Role.SALES_PROMOTER;
  if (actor.role === Role.HR_MANAGER) return Role.PROJECT_MANAGER;
  throw new HttpError(403, 'Role cannot publish offers');
}

function asIso(value?: Date | null) {
  return value ? new Date(value).toISOString() : null;
}

/** The only serializer for JobOffer documents. */
export function toPublicJobOffer(offer: JobOfferDoc) {
  return {
    id: String(offer._id),
    ownerId: String(offer.ownerId),
    targetRole: offer.targetRole,
    title: offer.title,
    description: offer.description,
    headcount: offer.headcount,
    city: offer.city,
    location: offer.location ?? null,
    startDate: new Date(offer.startDate).toISOString(),
    endDate: new Date(offer.endDate).toISOString(),
    schedule: { days: [...offer.schedule.days], from: offer.schedule.from, to: offer.schedule.to },
    payCents: offer.payCents,
    payUnit: offer.payUnit,
    requiredSkills: offer.requiredSkills.map(String),
    minLevel: offer.minLevel,
    campaignId: offer.campaignId ? String(offer.campaignId) : null,
    status: offer.status,
    filledCount: offer.filledCount,
    publishedAt: asIso(offer.publishedAt),
    closedAt: asIso(offer.closedAt),
    createdAt: new Date(offer.createdAt).toISOString(),
    updatedAt: new Date(offer.updatedAt).toISOString(),
  };
}

async function activeSkillIds(ids: string[]) {
  const invalid = ids.filter((id) => !Types.ObjectId.isValid(id));
  const validIds = ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const skills = validIds.length ? await Skill.find({ _id: { $in: validIds }, isActive: true }).select({ _id: 1 }).lean() : [];
  const found = new Set(skills.map((skill) => String(skill._id)));
  invalid.push(...validIds.filter((id) => !found.has(String(id))).map(String));
  if (invalid.length) throw new HttpError(400, `Unknown or inactive required skills: ${invalid.join(', ')}`, 'INVALID_SKILLS');
  return validIds;
}

function validateDateAndSchedule(startDate: Date, endDate: Date, schedule?: OfferFields['schedule']) {
  if (endDate < startDate) throw new HttpError(400, 'endDate must be on or after startDate');
  if (schedule && schedule.from >= schedule.to) throw new HttpError(400, 'schedule.to must be after schedule.from');
}

async function ownedOffer(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const offer = await JobOffer.findOne({ $and: [{ _id: id }, { ownerId: actor.id }] }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');
  return offer;
}

function paginationFilter(cursor?: string) {
  if (!cursor) return {};
  if (!Types.ObjectId.isValid(cursor)) throw new HttpError(400, 'Invalid cursor', 'INVALID_CURSOR');
  return { _id: { $gt: new Types.ObjectId(cursor) } };
}

export async function createOffer(actor: Principal, body: OfferFields) {
  const requiredSkills = await activeSkillIds(body.requiredSkills);
  validateDateAndSchedule(body.startDate, body.endDate, body.schedule);
  const offer = await JobOffer.create({
    ...body,
    ownerId: actor.id,
    targetRole: targetRoleFor(actor),
    requiredSkills,
    status: OfferStatus.DRAFT,
    filledCount: 0,
  });
  return toPublicJobOffer(offer.toObject());
}

export async function listOffers(actor: Principal, query: { status?: string; cursor?: string; limit: number }) {
  const filters: QueryFilter<JobOfferDoc>[] = [paginationFilter(query.cursor)];
  if (query.status) filters.push({ status: query.status as JobOfferDoc['status'] });
  const scope = actor.role === Role.ADMIN ? {} : { ownerId: actor.id };
  const offers = await JobOffer.find({ $and: [scope, ...filters] }).sort({ _id: 1 }).limit(query.limit + 1).lean();
  return { items: offers.slice(0, query.limit).map(toPublicJobOffer), nextCursor: offers.length > query.limit ? String(offers[query.limit - 1]._id) : null };
}

export async function getOffer(actor: Principal, id: string) {
  return toPublicJobOffer(await ownedOffer(actor, id));
}

export async function updateOffer(actor: Principal, id: string, body: OfferPatch) {
  const current = await ownedOffer(actor, id);
  if (current.status !== OfferStatus.DRAFT) throw new HttpError(409, 'Only draft offers can be edited');
  const requiredSkills = body.requiredSkills === undefined ? undefined : await activeSkillIds(body.requiredSkills);
  const startDate = body.startDate ?? current.startDate;
  const endDate = body.endDate ?? current.endDate;
  const schedule = body.schedule ?? current.schedule;
  validateDateAndSchedule(startDate, endDate, schedule);
  const update: Record<string, unknown> = { ...body, ...(requiredSkills ? { requiredSkills } : {}) };
  const updated = await JobOffer.findOneAndUpdate(
    { $and: [{ _id: id }, { ownerId: actor.id }, { status: OfferStatus.DRAFT }] },
    { $set: update },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!updated) throw new HttpError(409, 'Only draft offers can be edited');
  return toPublicJobOffer(updated);
}

export async function publishOffer(actor: Principal, id: string) {
  const result = await JobOffer.updateOne(
    { $and: [{ _id: id }, { ownerId: actor.id }, { status: OfferStatus.DRAFT }] },
    { $set: { status: OfferStatus.OPEN, publishedAt: new Date() }, $unset: { closedAt: 1 } },
  );
  if (!result.modifiedCount) {
    const current = await ownedOffer(actor, id);
    if (current.status !== OfferStatus.DRAFT) throw new HttpError(409, 'Offer is already published or closed');
    throw new HttpError(409, 'Offer could not be published');
  }
  const offer = await ownedOffer(actor, id);
  emit('job.published', { offerId: String(offer._id), ownerId: actor.id, targetRole: offer.targetRole });
  audit('offer.published', { actorId: actor.id, offerId: String(offer._id) });
  return toPublicJobOffer(offer);
}

export async function closeOffer(actor: Principal, id: string) {
  const result = await JobOffer.updateOne(
    { $and: [{ _id: id }, { ownerId: actor.id }, { status: OfferStatus.OPEN }] },
    { $set: { status: OfferStatus.CLOSED, closedAt: new Date() } },
  );
  if (!result.modifiedCount) {
    const current = await ownedOffer(actor, id);
    throw new HttpError(409, current.status === OfferStatus.OPEN ? 'Offer could not be closed' : 'Only open offers can be closed');
  }
  const offer = await ownedOffer(actor, id);
  audit('offer.closed', { actorId: actor.id, offerId: String(offer._id) });
  return toPublicJobOffer(offer);
}

export async function listOpenOffers(actor: Principal, query: { city?: string; skill?: string; minPayCents?: number; near?: [number, number]; maxKm?: number; cursor?: string; limit: number }) {
  const filters: QueryFilter<JobOfferDoc>[] = [
    { status: OfferStatus.OPEN },
    { targetRole: actor.role === Role.PROJECT_MANAGER ? Role.PROJECT_MANAGER : Role.SALES_PROMOTER },
    paginationFilter(query.cursor),
  ];
  if (query.city) filters.push({ city: new RegExp(query.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') });
  if (query.minPayCents !== undefined) filters.push({ payCents: { $gte: query.minPayCents } });
  if (query.skill) {
    if (!Types.ObjectId.isValid(query.skill)) throw new HttpError(400, 'Invalid skill id', 'INVALID_SKILL');
    filters.push({ requiredSkills: new Types.ObjectId(query.skill) });
  }
  if (query.near) filters.push({ location: { $near: { $geometry: { type: 'Point', coordinates: query.near }, $maxDistance: (query.maxKm ?? 25) * 1000 } } });
  const offers = await JobOffer.find({ $and: filters }).sort({ _id: 1 }).limit(query.limit + 1).lean();
  return { items: offers.slice(0, query.limit).map(toPublicJobOffer), nextCursor: offers.length > query.limit ? String(offers[query.limit - 1]._id) : null };
}
