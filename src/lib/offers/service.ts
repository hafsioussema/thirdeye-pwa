import { Types, type QueryFilter } from 'mongoose';
import { offerDateIssues } from './dates';
import { audit } from '@/lib/auth/audit';
import type { Principal } from '@/lib/auth/principal';
import { HIRED_FILTER, Role } from '@/lib/auth/roles';
import { CareerLevelKey } from '@/lib/career/levels';
import { emit } from '@/lib/events/bus';
import { HttpError } from '@/lib/http/errors';
import { JobOffer, OfferStatus, type JobOfferDoc, type OfferTargetRole } from '@/models/JobOffer';
import { Skill } from '@/models/Skill';
import { User } from '@/models/User';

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
  store?: { name: string; location: { lat: number; lng: number } } | null;
};

type OfferPatch = Partial<OfferFields>;

/** A store is where promoters work: an offer for project managers has none. */
function assertStoreFor(targetRole: OfferTargetRole, store: OfferFields['store']) {
  if (store && targetRole !== Role.SALES_PROMOTER) throw new HttpError(400, 'store: only offers for promoters have a store');
}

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
    store: offer.store ? { name: offer.store.name, location: { lat: offer.store.location.lat, lng: offer.store.location.lng } } : null,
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
  // Start rules were checked by the schema when the start changed; here the pair, e.g. a new end against the saved start.
  const { endDate: endIssue } = offerDateIssues(startDate, endDate, { checkStart: false });
  if (endIssue) throw new HttpError(400, `endDate: ${endIssue}`, 'INVALID_DATES');
  if (schedule && schedule.from >= schedule.to) throw new HttpError(400, 'schedule.to must be after schedule.from');
}

async function ownedOffer(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const offer = await JobOffer.findOne({ $and: [{ _id: id }, { ownerId: actor.id }] }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');
  return offer;
}

/** Lists go newest first (ids grow with time): the next page holds the offers created before the cursor. */
function paginationFilter(cursor?: string) {
  if (!cursor) return {};
  if (!Types.ObjectId.isValid(cursor)) throw new HttpError(400, 'Invalid cursor', 'INVALID_CURSOR');
  return { _id: { $lt: new Types.ObjectId(cursor) } };
}

export async function createOffer(actor: Principal, body: OfferFields) {
  const targetRole = targetRoleFor(actor);
  assertStoreFor(targetRole, body.store);
  const requiredSkills = await activeSkillIds(body.requiredSkills);
  validateDateAndSchedule(body.startDate, body.endDate, body.schedule);
  const offer = await JobOffer.create({
    ...body,
    ownerId: actor.id,
    targetRole,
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
  const offers = await JobOffer.find({ $and: [scope, ...filters] }).sort({ _id: -1 }).limit(query.limit + 1).lean();
  return { items: offers.slice(0, query.limit).map(toPublicJobOffer), nextCursor: offers.length > query.limit ? String(offers[query.limit - 1]._id) : null };
}

export async function getOffer(actor: Principal, id: string) {
  return toPublicJobOffer(await ownedOffer(actor, id));
}

export async function updateOffer(actor: Principal, id: string, body: OfferPatch) {
  const current = await ownedOffer(actor, id);
  const canEdit = current.status === OfferStatus.DRAFT || (actor.role === Role.HR_MANAGER && current.status === OfferStatus.OPEN && current.targetRole === Role.PROJECT_MANAGER);
  if (!canEdit) throw new HttpError(409, 'Only draft offers can be edited, except open HR offers for project managers');
  assertStoreFor(current.targetRole, body.store);
  const requiredSkills = body.requiredSkills === undefined ? undefined : await activeSkillIds(body.requiredSkills);
  const startDate = body.startDate ?? current.startDate;
  const endDate = body.endDate ?? current.endDate;
  const schedule = body.schedule ?? current.schedule;
  validateDateAndSchedule(startDate, endDate, schedule);
  const update: Record<string, unknown> = { ...body, ...(requiredSkills ? { requiredSkills } : {}) };
  const updated = await JobOffer.findOneAndUpdate(
    {
      $and: [
        { _id: id },
        { ownerId: actor.id },
        {
          $or: [
            { status: OfferStatus.DRAFT },
            { status: OfferStatus.OPEN, targetRole: Role.PROJECT_MANAGER, ownerId: actor.id },
          ],
        },
      ],
    },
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

/** Deletes a draft offer of the caller. A published offer has candidates and history: close it instead (409). */
export async function deleteOffer(actor: Principal, id: string) {
  const offer = await ownedOffer(actor, id);
  if (offer.status !== OfferStatus.DRAFT) throw new HttpError(409, 'Only draft offers can be deleted; close a published offer instead', 'NOT_DRAFT');
  const { deletedCount } = await JobOffer.deleteOne({ _id: id, ownerId: actor.id, status: OfferStatus.DRAFT });
  if (!deletedCount) throw new HttpError(409, 'Offer was published meanwhile', 'NOT_DRAFT');
  audit('offer.deleted', { actorId: actor.id, offerId: id });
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
  const offers = await JobOffer.find({ $and: filters }).sort({ _id: -1 }).limit(query.limit + 1).lean(); // newest first
  return { items: offers.slice(0, query.limit).map(toPublicJobOffer), nextCursor: offers.length > query.limit ? String(offers[query.limit - 1]._id) : null };
}

/**
 * Suggérer des candidats pour une offre (propriétaire seulement).
 * Applique hardFilters, calcule le score, exclut ceux qui ont déjà postulé, trie par score décroissant.
 */
export async function suggestCandidates(actor: Principal, offerId: string, limit = 20) {
  if (!Types.ObjectId.isValid(offerId)) throw new HttpError(404, 'Not Found');

  // Vérifier que l'acteur est bien le propriétaire de l'offre
  const offer = await JobOffer.findOne({ _id: offerId, ownerId: actor.id }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');

  // Charger les IDs des candidats qui ont déjà postulé
  const { Application } = await import('@/models/Application');
  const existingApplications = await Application.find({ offerId: offer._id }).select({ applicantId: 1 }).lean();
  const appliedIds = new Set(existingApplications.map((app) => String(app.applicantId)));

  // Charger les utilisateurs du rôle cible qui sont embauchés ET actifs
  const users = await User.find({
    role: offer.targetRole,
    ...HIRED_FILTER,
    deactivatedAt: null, // Seulement les utilisateurs actifs
  }).lean();

  // Charger leurs profils
  const { ProfessionalProfile } = await import('@/models/ProfessionalProfile');
  const profiles = await ProfessionalProfile.find({
    userId: { $in: users.map((u) => u._id) },
  }).lean();

  const profileByUserId = new Map(profiles.map((p) => [String(p.userId), p]));

  // Préparer l'offre pour le matching
  const { hardFilters, score } = await import('@/lib/matching');
  const offerData = {
    targetRole: offer.targetRole,
    requiredSkills: offer.requiredSkills.map(String),
    minLevel: offer.minLevel,
    startDate: offer.startDate,
    endDate: offer.endDate,
    schedule: offer.schedule, // Inclure les jours de travail
    location: offer.location,
    campaignBrand: undefined, // À enrichir avec le module campagnes
  };

  // Évaluer chaque candidat
  type ScoredCandidate = {
    userId: string;
    profile: typeof profiles[0];
    score: number;
    breakdown: ReturnType<typeof score>['breakdown'];
  };

  const candidates: ScoredCandidate[] = [];

  for (const user of users) {
    const userId = String(user._id);

    // Exclure ceux qui ont déjà postulé
    if (appliedIds.has(userId)) continue;

    const profile = profileByUserId.get(userId);
    if (!profile) continue;

    // Préparer le profil pour le matching
    const profileData = {
      userId,
      role: user.role,
      careerLevel: profile.careerLevel,
      skills: profile.skills.map(String),
      availability: profile.availability,
      location: profile.location,
      stats: profile.stats,
    };

    // Appliquer les filtres durs
    const filterResult = hardFilters(offerData, profileData);
    if (!filterResult.passed) continue;

    // Calculer le score
    const matchScore = score(offerData, profileData);

    candidates.push({
      userId,
      profile,
      score: matchScore.total,
      breakdown: matchScore.breakdown,
    });
  }

  // Trier par score décroissant puis userId pour stabilité
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.userId.localeCompare(b.userId);
  });

  // Limiter à 20 résultats
  const topCandidates = candidates.slice(0, Math.min(limit, 20));

  // Charger les compétences pour la sérialisation
  const { Skill } = await import('@/models/Skill');
  const allSkillIds = new Set<string>();
  for (const candidate of topCandidates) {
    for (const skillId of candidate.profile.skills) {
      allSkillIds.add(String(skillId));
    }
  }

  const skills = await Skill.find({ _id: { $in: [...allSkillIds].map((id) => new Types.ObjectId(id)) }, isActive: true }).lean();
  const skillById = new Map(skills.map((skill) => [String(skill._id), skill]));

  // Sérialiser sans révéler les contacts
  return topCandidates.map((candidate) => {
    const skillDocs = candidate.profile.skills
      .map((skillId) => skillById.get(String(skillId)))
      .filter((skill): skill is NonNullable<typeof skill> => skill !== undefined)
      .map((skill) => ({ id: String(skill._id), name: skill.name, category: skill.category }));

    return {
      id: candidate.userId,
      headline: candidate.profile.headline ?? null,
      bio: candidate.profile.bio ?? null,
      city: candidate.profile.city ?? null,
      location: candidate.profile.location ?? null,
      skills: skillDocs,
      careerLevel: candidate.profile.careerLevel,
      stats: {
        missions: candidate.profile.stats.missions,
        hours: candidate.profile.stats.hours,
        ratingAvg: candidate.profile.stats.ratingAvg,
        ratingCount: candidate.profile.stats.ratingCount,
        reliability: candidate.profile.stats.reliability,
      },
      score: candidate.score,
      scoreBreakdown: candidate.breakdown,
    };
  });
}
