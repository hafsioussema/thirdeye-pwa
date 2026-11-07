import { Types } from 'mongoose';
import { audit } from '@/lib/auth/audit';
import type { Principal } from '@/lib/auth/principal';
import { CAREER_LEVEL_ORDER } from '@/lib/career/levels';
import { emit } from '@/lib/events/bus';
import { HttpError } from '@/lib/http/errors';
import { score, MATCHING_RULES_VERSION } from '@/lib/matching';
import { Application, ApplicationStatus, type ApplicationDoc } from '@/models/Application';
import { JobOffer, OfferStatus } from '@/models/JobOffer';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { Skill } from '@/models/Skill';
import { User } from '@/models/User';
import { Role } from '@/lib/auth/roles';
import { dayString, freeRanges, toDay } from '@/lib/teams/days';
import { assign } from '@/lib/teams/service';
import { TeamAssignment } from '@/models/TeamAssignment';
import { createApplicationNotification } from '@/lib/notifications/service';

function asIso(value?: Date | null) {
  return value ? new Date(value).toISOString() : null;
}

export function toPublicApplication(app: ApplicationDoc) {
  return {
    id: String(app._id),
    offerId: String(app.offerId),
    applicantId: String(app.applicantId),
    status: app.status,
    message: app.message,
    score: app.score,
    scoreBreakdown: app.scoreBreakdown.map((item) => ({
      criterion: item.criterion,
      weight: item.weight,
      value: item.value,
      contribution: item.contribution,
    })),
    rulesVersion: app.rulesVersion,
    decidedAt: asIso(app.decidedAt),
    decidedBy: app.decidedBy ? String(app.decidedBy) : null,
    createdAt: new Date(app.createdAt).toISOString(),
    updatedAt: new Date(app.updatedAt).toISOString(),
  };
}

function paginationFilter(cursor?: string) {
  if (!cursor) return {};
  if (!Types.ObjectId.isValid(cursor)) throw new HttpError(400, 'Invalid cursor', 'INVALID_CURSOR');
  return { _id: { $gt: new Types.ObjectId(cursor) } };
}

/**
 * Créer une candidature. Vérifie le rôle, le palier, l'offre ouverte, l'embauche et calcule le score.
 */
export async function createApplication(actor: Principal, offerId: string, body: { message: string }) {
  // Validation de l'ID de l'offre
  if (!Types.ObjectId.isValid(offerId)) throw new HttpError(404, 'Not Found');

  // Charger l'offre
  const offer = await JobOffer.findById(offerId).lean();
  if (!offer) throw new HttpError(404, 'Not Found');

  // L'offre doit être ouverte
  if (offer.status !== OfferStatus.OPEN) {
    throw new HttpError(409, 'Offer is not open', 'OFFER_NOT_OPEN');
  }

  // Charger l'utilisateur et son profil
  const user = await User.findById(actor.id).lean();
  if (!user) throw new HttpError(401, 'User not found');

  // Le candidat doit être embauché
  if (!actor.isHired) throw new HttpError(403, 'Not hired', 'NOT_HIRED');

  // Le rôle du candidat DOIT correspondre au rôle cible de l'offre
  if (user.role !== offer.targetRole) {
    throw new HttpError(403, 'Your role does not match the offer target role', 'NOT_ELIGIBLE');
  }

  const profile = await ProfessionalProfile.findOne({ userId: actor.id }).lean();
  if (!profile) throw new HttpError(400, 'Professional profile not found', 'PROFILE_NOT_FOUND');

  // Le palier du candidat doit être >= au palier minimum de l'offre
  const profileLevelIndex = CAREER_LEVEL_ORDER.indexOf(profile.careerLevel);
  const offerMinLevelIndex = CAREER_LEVEL_ORDER.indexOf(offer.minLevel);
  if (profileLevelIndex < offerMinLevelIndex) {
    throw new HttpError(403, 'Your level is below the minimum required', 'NOT_ELIGIBLE');
  }

  // Calcul du score de matching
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

  const profileData = {
    userId: String(profile.userId),
    role: user.role,
    careerLevel: profile.careerLevel,
    skills: profile.skills.map(String),
    availability: profile.availability,
    location: profile.location,
    stats: profile.stats,
  };

  const matchingScore = score(offerData, profileData);

  // Créer la candidature (l'index unique (offerId, applicantId) empêche les doublons)
  try {
    const application = await Application.create({
      offerId: offer._id,
      applicantId: actor.id,
      status: ApplicationStatus.APPLIED,
      message: body.message,
      score: matchingScore.total,
      scoreBreakdown: matchingScore.breakdown,
      rulesVersion: MATCHING_RULES_VERSION,
    });

    await createApplicationNotification({
      userId: String(offer.ownerId),
      applicationId: String(application._id),
      offerId: String(offer._id),
      title: 'Nouvelle candidature reçue 📩',
      message: `${user.name} a postulé à votre offre ${offer.title}.`,
      type: 'NEW_APPLICATION',
    });

    // Émettre l'événement
    emit('application.received', {
      applicationId: String(application._id),
      offerId: String(offer._id),
      applicantId: String(actor.id),
      score: matchingScore.total,
    });

    return toPublicApplication(application.toObject());
  } catch (error: unknown) {
    // Erreur de duplicate key sur l'index unique
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
      throw new HttpError(409, 'You have already applied to this offer', 'ALREADY_APPLIED');
    }
    throw error;
  }
}

/**
 * Retirer sa propre candidature (statut WITHDRAWN).
 */
export async function withdrawApplication(actor: Principal, applicationId: string) {
  if (!Types.ObjectId.isValid(applicationId)) throw new HttpError(404, 'Not Found');

  const application = await Application.findOne({
    _id: applicationId,
    applicantId: actor.id,
  }).lean();

  if (!application) throw new HttpError(404, 'Not Found');

  // On ne peut retirer que les candidatures en statut APPLIED ou SHORTLISTED
  if (![ApplicationStatus.APPLIED, ApplicationStatus.SHORTLISTED].includes(application.status)) {
    throw new HttpError(409, 'Cannot withdraw this application', 'CANNOT_WITHDRAW');
  }

  const updated = await Application.findOneAndUpdate(
    { _id: applicationId, applicantId: actor.id, status: { $in: [ApplicationStatus.APPLIED, ApplicationStatus.SHORTLISTED] } },
    { $set: { status: ApplicationStatus.WITHDRAWN } },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) throw new HttpError(409, 'Cannot withdraw this application', 'CANNOT_WITHDRAW');

  return toPublicApplication(updated);
}

/**
 * Lister mes candidatures.
 */
export async function listOwnApplications(actor: Principal, query: { cursor?: string; limit: number }) {
  const filters = [{ applicantId: actor.id }, paginationFilter(query.cursor)];
  const applications = await Application.find({ $and: filters })
    .sort({ createdAt: -1, _id: 1 })
    .limit(query.limit + 1)
    .lean();

  const sliced = applications.slice(0, query.limit);
  const offerIds = sliced.map((a) => a.offerId);
  const offers = await JobOffer.find({ _id: { $in: offerIds } }).lean();
  const offerMap = new Map(offers.map((o) => [String(o._id), o]));

  const items = sliced.map((app) => {
    const base = toPublicApplication(app);
    const offer = offerMap.get(String(app.offerId));
    return {
      ...base,
      appliedAt: base.createdAt,
      offer: offer
        ? {
            id: String(offer._id),
            title: offer.title,
            city: offer.city,
            startDate: new Date(offer.startDate).toISOString(),
            endDate: new Date(offer.endDate).toISOString(),
            payCents: offer.payCents,
            payUnit: offer.payUnit,
            status: offer.status,
          }
        : null,
    };
  });

  return {
    items,
    nextCursor: applications.length > query.limit ? String(applications[query.limit - 1]._id) : null,
  };
}


/**
 * Lister les candidatures d'une offre (propriétaire seulement), triées par score décroissant.
 */
export async function listOfferApplications(actor: Principal, offerId: string, query: { cursor?: string; limit: number }) {
  if (!Types.ObjectId.isValid(offerId)) throw new HttpError(404, 'Not Found');

  // Vérifier que l'acteur est bien le propriétaire de l'offre
  const offer = await JobOffer.findOne({ _id: offerId, ownerId: actor.id }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');

  const filters = [{ offerId: offer._id }, paginationFilter(query.cursor)];
  const applications = await Application.find({ $and: filters })
    .sort({ score: -1, createdAt: 1, _id: 1 })
    .limit(query.limit + 1)
    .lean();

  const sliced = applications.slice(0, query.limit);
  const applicantIds = sliced.map((application) => application.applicantId);
  const [users, profiles] = await Promise.all([
    User.find({ _id: { $in: applicantIds } }, { name: 1, email: 1, phone: 1 }).lean(),
    ProfessionalProfile.find({ userId: { $in: applicantIds } }).lean(),
  ]);
  const skills = await Skill.find({ _id: { $in: profiles.flatMap((profile) => profile.skills) } }, { name: 1 }).lean();
  const usersById = new Map(users.map((user) => [String(user._id), user]));
  const profilesByUserId = new Map(profiles.map((profile) => [String(profile.userId), profile]));
  const skillsById = new Map(skills.map((skill) => [String(skill._id), skill.name]));

  return {
    offer: {
      id: String(offer._id),
      title: offer.title,
      headcount: offer.headcount,
      filledCount: offer.filledCount,
      status: offer.status,
    },
    items: sliced.map((application) => {
      const user = usersById.get(String(application.applicantId));
      const profile = profilesByUserId.get(String(application.applicantId));
      return {
        ...toPublicApplication(application),
        appliedAt: new Date(application.createdAt).toISOString(),
        applicant: {
          id: String(application.applicantId),
          name: user?.name ?? null,
          email: user?.email ?? null,
          phone: profile?.phone ?? user?.phone ?? null,
          headline: profile?.headline ?? null,
          city: profile?.city ?? null,
          careerLevel: profile?.careerLevel ?? 'BEGINNER',
          skills: profile?.skills.map((id) => skillsById.get(String(id))).filter((name): name is string => Boolean(name)) ?? [],
        },
      };
    }),
    nextCursor: applications.length > query.limit ? String(applications[query.limit - 1]._id) : null,
  };
}

/**
 * Présélectionner une candidature (propriétaire de l'offre).
 */
export async function shortlistApplication(actor: Principal, applicationId: string) {
  if (!Types.ObjectId.isValid(applicationId)) throw new HttpError(404, 'Not Found');

  const application = await Application.findById(applicationId).lean();
  if (!application) throw new HttpError(404, 'Not Found');

  // Vérifier que l'acteur est bien le propriétaire de l'offre
  const offer = await JobOffer.findOne({ _id: application.offerId, ownerId: actor.id }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');

  // Transition conditionnelle sur le statut courant
  const updated = await Application.findOneAndUpdate(
    { _id: applicationId, status: ApplicationStatus.APPLIED },
    { $set: { status: ApplicationStatus.SHORTLISTED, decidedAt: new Date(), decidedBy: actor.id } },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const current = await Application.findById(applicationId).lean();
    if (current && current.status !== ApplicationStatus.APPLIED) {
      throw new HttpError(409, 'Application is not in APPLIED status', 'INVALID_STATUS');
    }
    throw new HttpError(409, 'Could not shortlist application');
  }

  return toPublicApplication(updated);
}

/**
 * Accepter une candidature (propriétaire de l'offre).
 * Ordre atomique : (a) incrémente offer.filledCount si < headcount ET status = OPEN,
 * (b) transition conditionnelle de l'application, (c) compensation si (b) échoue,
 * (d) passage à FILLED si headcount atteint.
 */
export async function acceptApplication(actor: Principal, applicationId: string) {
  if (!Types.ObjectId.isValid(applicationId)) throw new HttpError(404, 'Not Found');

  const application = await Application.findById(applicationId).lean();
  if (!application) throw new HttpError(404, 'Not Found');

  // Vérifier que l'acteur est bien le propriétaire de l'offre
  const offer = await JobOffer.findOne({ _id: application.offerId, ownerId: actor.id }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');

  const applicant = await User.findById(application.applicantId).lean();
  if (!applicant) throw new HttpError(404, 'Applicant not found');

  // A promoter joins the PM's team for the offer's days, except the days they are already booked elsewhere (and days
  // already past): accepting never fails on a partial clash, the free days are assigned and the rest is reported.
  const assignmentIds: Types.ObjectId[] = [];
  const periods: { startsAt: string; endsAt: string }[] = [];
  let busy: { startsAt: string; endsAt: string }[] = [];
  if (applicant.role === Role.SALES_PROMOTER) {
    const from = toDay(dayString(new Date(offer.startDate)));
    const to = toDay(dayString(new Date(offer.endDate)));
    const clashes = await TeamAssignment.find(
      { promoterId: applicant._id, cancelledAt: null, startsAt: { $lte: to }, endsAt: { $gte: from } },
      { startsAt: 1, endsAt: 1 },
    ).lean();
    busy = clashes.map((c) => ({ startsAt: dayString(c.startsAt < from ? from : c.startsAt), endsAt: dayString(c.endsAt > to ? to : c.endsAt) }));
    for (const range of freeRanges(from, to, clashes)) {
      // The offer's daily hours become the promoter's shift (check-in times and lateness on the PM's side).
      const shift = offer.schedule?.to > offer.schedule?.from ? { from: offer.schedule.from, to: offer.schedule.to } : undefined;
      const assignment = await assign(actor, { promoterId: String(applicant._id), startsAt: dayString(range.startsAt), endsAt: dayString(range.endsAt), shift });
      assignmentIds.push(new Types.ObjectId(assignment.id));
      periods.push({ startsAt: assignment.startsAt, endsAt: assignment.endsAt });
    }
  }

  // (a) Incrémenter filledCount atomiquement (seulement si status = OPEN ET filledCount < headcount)
  const offerUpdated = await JobOffer.findOneAndUpdate(
    { _id: offer._id, status: OfferStatus.OPEN, filledCount: { $lt: offer.headcount } },
    { $inc: { filledCount: 1 } },
    { returnDocument: 'after' },
  ).lean();

  if (!offerUpdated) {
    if (assignmentIds.length) await TeamAssignment.deleteMany({ _id: { $in: assignmentIds } });
    // L'offre n'est pas OPEN ou déjà pleine
    const currentOffer = await JobOffer.findById(offer._id).lean();
    if (!currentOffer) throw new HttpError(404, 'Offer not found');
    // Full first: the last position taken turns the offer FILLED, and later accepts must say "full", not "closed".
    if (currentOffer.status === OfferStatus.FILLED || currentOffer.filledCount >= currentOffer.headcount) {
      throw new HttpError(409, 'All positions are filled', 'OFFER_FILLED');
    }
    if (currentOffer.status !== OfferStatus.OPEN) {
      throw new HttpError(403, 'Offer is not open', 'OFFER_NOT_OPEN');
    }
    throw new HttpError(409, 'Could not reserve position');
  }

  // (b) Transition conditionnelle de l'application (APPLIED ou SHORTLISTED → ACCEPTED)
  const updated = await Application.findOneAndUpdate(
    { _id: applicationId, status: { $in: [ApplicationStatus.APPLIED, ApplicationStatus.SHORTLISTED] } },
    { $set: { status: ApplicationStatus.ACCEPTED, decidedAt: new Date(), decidedBy: actor.id } },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    if (assignmentIds.length) await TeamAssignment.deleteMany({ _id: { $in: assignmentIds } });
    // (c) Compensation : décrémenter filledCount car la transition a échoué
    await JobOffer.updateOne({ _id: offer._id }, { $inc: { filledCount: -1 } });

    const current = await Application.findById(applicationId).lean();
    if (current && ![ApplicationStatus.APPLIED, ApplicationStatus.SHORTLISTED].includes(current.status)) {
      throw new HttpError(409, 'Application cannot be accepted from this status', 'INVALID_STATUS');
    }
    throw new HttpError(409, 'Could not accept application');
  }

  // (d) Si filledCount atteint headcount, passer l'offre en FILLED atomiquement
  if (offerUpdated.filledCount >= offerUpdated.headcount) {
    await JobOffer.updateOne({ _id: offer._id, status: OfferStatus.OPEN }, { $set: { status: OfferStatus.FILLED } });
  }

  // Émettre l'événement et l'audit
  emit('agent.hired', {
    applicationId: String(updated._id),
    offerId: String(offer._id),
    applicantId: String(application.applicantId),
  });

  audit('application.accepted', {
    actorId: actor.id,
    applicationId: String(updated._id),
    applicantId: String(application.applicantId),
    offerId: String(offer._id),
  });
  await createApplicationNotification({
    userId: String(application.applicantId),
    applicationId: String(updated._id),
    title: 'Candidature Acceptée 🎉',
    message: `Votre candidature pour la mission ${offer.title} a été retenue par le Chef de Projet !`,
    type: 'OFFER_ACCEPTED',
  });

  // `assignment`: the team days created, and the days skipped because the promoter was already booked.
  return { ...toPublicApplication(updated), assignment: { periods, busy } };
}

/**
 * Refuser une candidature (propriétaire de l'offre).
 */
export async function rejectApplication(actor: Principal, applicationId: string) {
  if (!Types.ObjectId.isValid(applicationId)) throw new HttpError(404, 'Not Found');

  const application = await Application.findById(applicationId).lean();
  if (!application) throw new HttpError(404, 'Not Found');

  // Vérifier que l'acteur est bien le propriétaire de l'offre
  const offer = await JobOffer.findOne({ _id: application.offerId, ownerId: actor.id }).lean();
  if (!offer) throw new HttpError(404, 'Not Found');

  // Transition conditionnelle sur le statut courant (APPLIED ou SHORTLISTED)
  const updated = await Application.findOneAndUpdate(
    { _id: applicationId, status: { $in: [ApplicationStatus.APPLIED, ApplicationStatus.SHORTLISTED] } },
    { $set: { status: ApplicationStatus.REJECTED, decidedAt: new Date(), decidedBy: actor.id } },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const current = await Application.findById(applicationId).lean();
    if (current && ![ApplicationStatus.APPLIED, ApplicationStatus.SHORTLISTED].includes(current.status)) {
      throw new HttpError(409, 'Application cannot be rejected from this status', 'INVALID_STATUS');
    }
    throw new HttpError(409, 'Could not reject application');
  }

  audit('application.rejected', {
    actorId: actor.id,
    applicationId: String(updated._id),
    applicantId: String(application.applicantId),
    offerId: String(offer._id),
  });
  await createApplicationNotification({
    userId: String(application.applicantId),
    applicationId: String(updated._id),
    title: 'Mise à jour de votre candidature',
    message: `Votre candidature pour la mission ${offer.title} a été refusée par le Chef de Projet.`,
    type: 'OFFER_REJECTED',
  });

  return toPublicApplication(updated);
}
