import { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { TeamAssignment } from '@/models/TeamAssignment';
import { DEFAULT_SHIFT, trimToWorkDays } from './attendance';
import { dayString, freeRanges, toDay } from './days';
import { assign, offerWorkDays } from './service';
import { unavailableDuring } from './unavailability';

// Staffing a promoter from a job offer: what the recruitment module calls when a PM accepts a promoter's application.
//
// Pour Oumayma (recrutement, src/lib/applications/service.ts, acceptApplication) : la boucle qui crée les missions
// (requête TeamAssignment, freeRanges, puis assign() par période) peut être remplacée par un seul appel :
//
//   if (applicant.role === Role.SALES_PROMOTER) ({ assignmentIds, periods, busy } = await staffFromOffer(actor, String(applicant._id), offer));
//
// Ce que la fonction fait en plus de la boucle actuelle :
// - elle saute aussi les jours d'indisponibilité du promoteur (sinon assign() les refuse : 409 PROMOTER_UNAVAILABLE) ;
// - les missions suivent les jours de l'offre (schedule.days, par exemple lundi à vendredi : pas de week-end) ;
// - elles sont liées à l'offre et donc à sa campagne (offerId) : le coût et les ventes comptent pour Emna ;
// - si une création échoue, celles déjà faites sont supprimées : jamais de mission à moitié créée.
// `assignmentIds`, `periods` et `busy` ont la même forme que dans ta boucle : la suite (annulation si l'offre est pleine,
// notification) reste la même. Questions : Oussema.

export type OfferForStaffing = {
  _id: Types.ObjectId;
  startDate: Date;
  endDate: Date;
  schedule?: { days?: string[]; from: string; to: string } | null;
  /** The offer's store (JobOffer.store, set by the recruitment module): the missions are there, on the Team map. */
  store?: { name: string; location: { lat: number; lng: number } } | null;
};

/**
 * Gives the promoter missions on the caller's team for the offer's days, except the days already past, the days they
 * work elsewhere and the days they said they cannot work: one mission per free period, on the offer's week days and
 * hours, in the offer's store when it has one, tied to the offer (and its campaign). All or nothing: if one cannot be made, those already made are removed
 * and the error is thrown. `busy` lists the periods left out because of another mission or a day they cannot work.
 */
export async function staffFromOffer(pm: Principal, promoterId: string, offer: OfferForStaffing) {
  const from = toDay(dayString(new Date(offer.startDate)));
  const to = toDay(dayString(new Date(offer.endDate)));
  const [missions, off] = await Promise.all([
    TeamAssignment.find({ promoterId, cancelledAt: null, startsAt: { $lte: to }, endsAt: { $gte: from } }, { startsAt: 1, endsAt: 1 }).lean(),
    unavailableDuring(from, to, [promoterId]),
  ]);
  const taken = [
    ...missions.map((m) => ({ startsAt: m.startsAt, endsAt: m.endsAt })),
    ...(off.get(promoterId) ?? []).map((p) => ({ startsAt: toDay(p.startsAt), endsAt: toDay(p.endsAt) })),
  ];
  const busy = taken
    .map((c) => ({ startsAt: dayString(c.startsAt < from ? from : c.startsAt), endsAt: dayString(c.endsAt > to ? to : c.endsAt) }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const workDays = offerWorkDays(offer.schedule?.days) ?? undefined;
  const shift = offer.schedule && offer.schedule.to > offer.schedule.from ? { from: offer.schedule.from, to: offer.schedule.to } : { ...DEFAULT_SHIFT };
  const where = offer.store ? { storeName: offer.store.name, location: { lat: offer.store.location.lat, lng: offer.store.location.lng } } : {};

  const assignmentIds: Types.ObjectId[] = [];
  const periods: { startsAt: string; endsAt: string }[] = [];
  try {
    for (const range of freeRanges(from, to, taken)) {
      // A free period with no work day of the offer in it (a weekend for a Monday to Friday offer) makes no mission.
      const days = trimToWorkDays({ workDays }, dayString(range.startsAt), dayString(range.endsAt));
      if (!days) continue;
      const mission = await assign(pm, { promoterId, ...days, shift, ...where, ...(workDays && { workDays }), offerId: String(offer._id) });
      assignmentIds.push(new Types.ObjectId(mission.id));
      periods.push({ startsAt: mission.startsAt, endsAt: mission.endsAt });
    }
  } catch (e) {
    if (assignmentIds.length) await TeamAssignment.deleteMany({ _id: { $in: assignmentIds } });
    throw e;
  }
  return { assignmentIds, periods, busy };
}
