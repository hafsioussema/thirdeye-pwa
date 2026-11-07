import { Campaign } from '@/models/Campaign';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { addDays, dayString, today } from '../teams/days';
import type { FieldResults } from './emna-integrations';
import { findOwn } from './service';
import { type CampaignObjective, isObjective, normalizeTnd } from './types';

/*
 * BF-29: what a campaign brought back for what it cost. Costs are the campaign's real spending; results are what
 * its promoters report each evening (units sold, shoppers spoken to, samples given). The brand gives what one unit
 * sold brings it (`unitValue`) to get a ROI.
 *
 * Spec for the team module (étudiant 4): the day reports are not tied to a campaign yet, so the results are sample
 * data ("exemple"). Needed: an optional `campaignId` on TeamAssignment (chosen by the PM when creating the mission,
 * from the brand's campaigns), then a public function in src/lib/teams/public.ts:
 *   fieldResultsForCampaign(campaignId: string): Promise<FieldResults | null>
 * summing TeamDayReport.sales / contacts / samples of the campaign's missions (cancelled ones excepted), with the
 * number of reports and the last reported day. Campaigns then binds it in providers.ts (salesReports).
 */

/** The figure put first, from the campaign's objective: sales objectives look at the return, the others at reach. */
export type RoiHeadline = 'roi' | 'costPerSale' | 'costPerContact';

const REACH_OBJECTIVES: readonly CampaignObjective[] = ['notoriete', 'image', 'contacts'];

export function headlineFor(objective: CampaignObjective | null | undefined, hasUnitValue: boolean): RoiHeadline {
  if (objective && REACH_OBJECTIVES.includes(objective)) return 'costPerContact';
  return hasUnitValue ? 'roi' : 'costPerSale';
}

export type CampaignRoi = {
  spent: number;
  results: FieldResults | null;
  unitValue: number | null;
  /** units × unitValue; null without a unit value. */
  returns: number | null;
  /** (returns − spent) ÷ spent, in %, one decimal; null without returns or spending. */
  roiPercent: number | null;
  /** TND spent per unit sold, contact, sample; null when there are none. */
  costPerSale: number | null;
  costPerContact: number | null;
  costPerSample: number | null;
  headline: RoiHeadline;
};

const per = (spent: number, n: number | undefined) => (n && n > 0 && spent > 0 ? normalizeTnd(spent / n) : null);

export function computeRoi(o: { spent: number; results: FieldResults | null; unitValue: number | null; objective?: CampaignObjective | null }): CampaignRoi {
  const { spent, results, unitValue } = o;
  const returns = results && unitValue !== null ? normalizeTnd(results.units * unitValue) : null;
  const roiPercent = returns !== null && spent > 0 ? Math.round(((returns - spent) / spent) * 1000) / 10 : null;
  return {
    spent,
    results,
    unitValue,
    returns,
    roiPercent,
    costPerSale: per(spent, results?.units),
    costPerContact: per(spent, results?.contacts),
    costPerSample: per(spent, results?.samples),
    headline: headlineFor(o.objective, unitValue !== null),
  };
}

/** Sample results until the team module ships fieldResultsForCampaign: per promoter and per day worked. */
const SAMPLE_PER_DAY = { units: 14, contacts: 55, samples: 35 };

/** A stable 0.8 to 1.2 factor per campaign, so two sample campaigns don't show the same figures. */
const spread = (id: string) => 0.8 + (parseInt(id.slice(-4), 16) % 41) / 100;

/**
 * Sample results ("exemple") for a campaign: its promoters (at least one) times the days already over, from its
 * start to yesterday or its last day. null before its first day is over.
 */
export function sampleFieldResults(c: { _id: { toString(): string }; startsAt: Date; endsAt: Date; needs?: { promoters?: { count?: number } } | null }, now = today()): FieldResults | null {
  const last = new Date(Math.min(addDays(now, -1).getTime(), c.endsAt.getTime()));
  const days = Math.floor((last.getTime() - c.startsAt.getTime()) / 86_400_000) + 1;
  if (days < 1) return null;
  const workDays = days * Math.max(1, c.needs?.promoters?.count ?? 1);
  const f = spread(String(c._id));
  return {
    units: Math.round(workDays * SAMPLE_PER_DAY.units * f),
    contacts: Math.round(workDays * SAMPLE_PER_DAY.contacts * f),
    samples: Math.round(workDays * SAMPLE_PER_DAY.samples * f),
    days: workDays,
    reportedUntil: dayString(last),
  };
}

/** The brand sets (or clears, null) what one unit sold brings it. Allowed on any of its campaigns, archived too. */
export async function setUnitValue(company: Principal, id: string, unitValue: number | null): Promise<{ unitValue: number | null }> {
  await findOwn(company, id);
  const value = unitValue === null ? null : normalizeTnd(unitValue);
  const row = await Campaign.findOneAndUpdate({ _id: id, companyId: company.id }, { $set: { unitValue: value } }, { returnDocument: 'after' }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  audit('campaign.unit_value_set', { actorId: company.id, campaignId: id, unitValue: value });
  return { unitValue: row.unitValue ?? null };
}

/** The ROI of one of the brand's campaigns, from what it spent and its field results (null = none reported). */
export async function campaignRoi(company: Principal, id: string, spent: number, results: FieldResults | null): Promise<CampaignRoi> {
  const c = await findOwn(company, id);
  return computeRoi({ spent, results, unitValue: c.unitValue ?? null, objective: isObjective(c.objective) ? c.objective : null });
}
