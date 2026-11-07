import { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { Campaign } from '@/models/Campaign';
import { JobOffer, OfferPayUnit } from '@/models/JobOffer';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamDayReport } from '@/models/TeamDayReport';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { daysWithin, storeToday, workedMin } from './attendance';
import { dayString, toDay } from './days';
import { paidMin } from './hours-rules';

// What the team module gives the campaign module about one campaign: what its promoters cost and what they sold. Like
// public.ts, other modules call these functions, never the team models. A mission belongs to a campaign through the job
// offer the PM staffed it from (TeamAssignment.offerId, campaignId, campaignSpaceId).
//
// Pour Emna (module Campagnes), à brancher dans src/lib/campaigns/providers.ts :
// - PromoterCosts.forCampaign -> promoterCostsForCampaign(company, campaignId) : même signature et même format
//                             { promoterId, days, amount } que ton interface. Montant en TND (3 décimales) calculé avec
//                             les heures qui comptent (pointage ou correction du PM) et la paie de l'offre (heure, jour
//                             ou mission). Remplace les données d'exemple.
// - SalesReports           -> salesForCampaign(company, campaignId) : attention, ce sont des UNITÉS vendues (plus clients,
//                             échantillons et dernier jour), pas des dinars ; c'est à Campagnes de les valoriser. null
//                             quand rien n'est encore rapporté.
// - staffingForCampaign(company, campaignId) : en plus, "3 promoteurs affectés sur 4 prévus" (needs.promoters.count)
//                             pour ta page campagne, si tu veux l'afficher.
// - PromoterPool.size      -> promoterCount() dans public.ts (ton fichier, laissé tel quel). Suggestion : n'y compter que
//                             les comptes actifs (isActive: true), un compte désactivé ne rejoint plus aucune équipe.
// Seules les missions liées à la campagne comptent (PM qui staffe depuis son offre, ou depuis le recrutement quand
// Oumayma passera offerId à assign()). Une campagne d'une autre marque renvoie [] ou null. Questions : Oussema.
// (Fichier séparé de public.ts exprès : ta branche crée aussi public.ts, ainsi le merge se fait sans conflit.)

/** One promoter's cost on a campaign so far: days worked and what they cost, in TND (3 decimals at most). */
export type PromoterCost = { promoterId: string; days: number; amount: number };

/** What the promoters reported on a campaign's stands: units sold, shoppers, samples, and the last day reported. */
export type CampaignSales = { units: number; contacts: number; samples: number; reports: number; reportedUntil: string };

/** How many promoters the campaign planned (its needs) and how many have a mission on it that is not over. */
export type CampaignStaffing = { needed: number | null; staffed: number };

const tnd = (millimes: number) => Math.round(millimes) / 1000;

/** The company's own campaign's missions (not cancelled), or none when the campaign is not theirs. */
async function missionsOf(company: Principal, campaignId: string) {
  if (!Types.ObjectId.isValid(campaignId) || !(await Campaign.exists({ _id: campaignId, companyId: company.id }))) return [];
  return TeamAssignment.find({ campaignId, cancelledAt: null }, { promoterId: 1, offerId: 1, startsAt: 1, endsAt: 1, workDays: 1 }).limit(2000).lean();
}

/**
 * What each promoter on the campaign has cost so far (the "promoteurs" category of the budget): the days they worked
 * up to today, priced with the pay of the job offer their mission comes from. The minutes are the ones that count in
 * the PM's Hours tab (check-in to check-out, or the PM's correction). Per hour: minutes worked; per day: days worked;
 * per mission: once per promoter and offer as soon as they worked a day. Empty for another company's campaign.
 */
export async function promoterCostsForCampaign(company: Principal, campaignId: string): Promise<PromoterCost[]> {
  const rows = await missionsOf(company, campaignId);
  if (!rows.length) return [];
  const today = storeToday();
  const ids = rows.map((r) => r._id);
  const [checks, fixes, offers] = await Promise.all([
    TeamCheckIn.find({ assignmentId: { $in: ids } }, { assignmentId: 1, day: 1, at: 1, leftAt: 1 }).lean(),
    TeamHoursFix.find({ assignmentId: { $in: ids } }, { assignmentId: 1, day: 1, workedMin: 1 }).lean(),
    JobOffer.find({ _id: { $in: rows.flatMap((r) => (r.offerId ? [r.offerId] : [])) } }, { payCents: 1, payUnit: 1 }).lean(),
  ]);
  const key = (r: { assignmentId: Types.ObjectId; day: Date }) => `${r.assignmentId}|${dayString(r.day)}`;
  const checkOf = new Map(checks.map((c) => [key(c), c]));
  const fixOf = new Map(fixes.map((f) => [key(f), f.workedMin]));
  const offerOf = new Map(offers.map((o) => [String(o._id), o]));

  const byPromoter = new Map<string, { days: number; millimes: number; missionPaid: Set<string> }>();
  for (const r of rows) {
    const offer = r.offerId ? offerOf.get(String(r.offerId)) : undefined;
    const p = byPromoter.get(String(r.promoterId)) ?? { days: 0, millimes: 0, missionPaid: new Set<string>() };
    for (const day of daysWithin({ startsAt: dayString(r.startsAt), endsAt: dayString(r.endsAt), workDays: r.workDays }, dayString(r.startsAt), today)) {
      const k = `${r._id}|${day}`;
      const minutes = paidMin(workedMin(checkOf.get(k)), fixOf.get(k));
      if (minutes <= 0) continue;
      p.days += 1;
      if (!offer) continue;
      if (offer.payUnit === OfferPayUnit.HOUR) p.millimes += (offer.payCents * minutes) / 60;
      else if (offer.payUnit === OfferPayUnit.DAY) p.millimes += offer.payCents;
      else if (!p.missionPaid.has(String(offer._id))) {
        p.missionPaid.add(String(offer._id));
        p.millimes += offer.payCents;
      }
    }
    byPromoter.set(String(r.promoterId), p);
  }
  return [...byPromoter].filter(([, p]) => p.days > 0).map(([promoterId, p]) => ({ promoterId, days: p.days, amount: tnd(p.millimes) }));
}

/**
 * What the promoters reported on the campaign so far (their end-of-day reports): units sold, shoppers spoken to,
 * samples given and the last day reported. null when nothing is reported yet or the campaign is not the company's.
 * Units, not money: the reports count units; the campaign module prices them.
 */
export async function salesForCampaign(company: Principal, campaignId: string): Promise<CampaignSales | null> {
  const rows = await missionsOf(company, campaignId);
  if (!rows.length) return null;
  const reports = await TeamDayReport.find({ assignmentId: { $in: rows.map((r) => r._id) } }, { day: 1, sales: 1, contacts: 1, samples: 1 }).lean();
  if (!reports.length) return null;
  return {
    units: reports.reduce((n, r) => n + r.sales, 0),
    contacts: reports.reduce((n, r) => n + r.contacts, 0),
    samples: reports.reduce((n, r) => n + r.samples, 0),
    reports: reports.length,
    reportedUntil: reports.map((r) => dayString(r.day)).sort().at(-1)!,
  };
}

/**
 * Promoters planned for the campaign (`needs.promoters.count`, null when not given) against those staffed: distinct
 * promoters with a mission on it that is planned or running. null for another company's campaign.
 */
export async function staffingForCampaign(company: Principal, campaignId: string): Promise<CampaignStaffing | null> {
  if (!Types.ObjectId.isValid(campaignId)) return null;
  const campaign = await Campaign.findOne({ _id: campaignId, companyId: company.id }, { needs: 1 }).lean();
  if (!campaign) return null;
  const staffed = await TeamAssignment.distinct('promoterId', { campaignId, cancelledAt: null, endedAt: null, endsAt: { $gte: toDay(storeToday()) } });
  return { needed: campaign.needs?.promoters?.count ?? null, staffed: staffed.length };
}
