import { Types } from 'mongoose';
import { Campaign } from '@/models/Campaign';
import { CampaignExpense } from '@/models/CampaignExpense';
import { CampaignSpace } from '@/models/CampaignSpace';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { audit } from '../auth/audit';
import { normalizeTnd, withTaxes } from './types';

/**
 * Budgets became TTC: a stand's "espaces" expense recorded before that carries the HT agreed price. This restates it at
 * the TTC (what its invoice asks), then resyncs Finance. Only an expense whose amount is still exactly the HT price is
 * touched, so it runs once per expense and never on one already TTC. Archived campaigns are read-only: left as they are.
 * Called before a brand's money is read; delete this file once every brand has been through it.
 */
/** Brands (or "brand:campaign") already restated by this server process: a one-off migration, not a check per visit. */
const restated = new Set<string>();

export async function restateStandCosts(companyId: string | Types.ObjectId, campaignId?: string | Types.ObjectId): Promise<void> {
  const key = campaignId ? `${String(companyId)}:${String(campaignId)}` : String(companyId);
  if (restated.has(String(companyId)) || restated.has(key)) return;
  try {
    const company = new Types.ObjectId(String(companyId));
    const expenses = await CampaignExpense.find(
      { $and: [{ companyId: company }, { source: 'stand' }, ...(campaignId ? [{ campaignId: new Types.ObjectId(String(campaignId)) }] : [])] },
      { campaignId: 1, sourceRef: 1, amount: 1 },
    ).lean();
    if (!expenses.length) {
      restated.add(key);
      return;
    }

    const [spaces, archived] = await Promise.all([
      CampaignSpace.find({ $and: [{ companyId: company }, { bookingId: { $in: expenses.flatMap((e) => (e.sourceRef ? [e.sourceRef] : [])) } }] }, { bookingId: 1, agreedPrice: 1 }).lean(),
      Campaign.find({ $and: [{ companyId: company }, { _id: { $in: expenses.map((e) => e.campaignId) } }, { archivedAt: { $ne: null } }] }, { _id: 1 }).lean(),
    ]);
    const agreed = new Map(spaces.map((s) => [s.bookingId, s.agreedPrice ?? null]));
    const closed = new Set(archived.map((c) => String(c._id)));

    const changed = new Set<string>();
    for (const e of expenses) {
      const ht = agreed.get(e.sourceRef ?? '');
      if (!ht || ht <= 0 || closed.has(String(e.campaignId)) || e.amount !== normalizeTnd(ht)) continue;
      const res = await CampaignExpense.updateOne({ _id: e._id, amount: e.amount }, { $set: { amount: withTaxes(ht) } });
      if (res.modifiedCount) changed.add(String(e.campaignId));
    }
    for (const id of changed) {
      audit('campaign.stand_costs_restated_ttc', { campaignId: id });
      await syncCampaignFinance(company, id);
    }
    restated.add(key);
  } catch (e) {
    // Never breaks a page: the next read tries again.
    console.error('Stand costs could not be restated TTC', e instanceof Error ? e.name : 'unknown');
  }
}
