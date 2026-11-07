import type { CampaignsSnapshot } from '@/components/campaigns/offline-store';
import { CampaignExpense } from '@/models/CampaignExpense';
import type { Principal } from '../auth/principal';
import { dayString } from '../teams/days';
import { listCampaigns, scopeFor } from './service';

/** Recent expenses kept per campaign on the phone: enough to check what was spent, small enough for localStorage. */
const EXPENSES_PER_CAMPAIGN = 30;

/**
 * The copy of the brand's campaigns the phone keeps for offline use: every campaign but the archived ones, with its
 * budget, spend and latest expenses. Read with the caller's scope like every other query.
 */
export async function offlineSnapshot(company: Principal, userName: string): Promise<CampaignsSnapshot> {
  const campaigns = (await listCampaigns(company, {})).filter((c) => c.status !== 'archived');
  const rows = campaigns.length
    ? await CampaignExpense.find({ $and: [scopeFor(company), { campaignId: { $in: campaigns.map((c) => c.id) } }] }, { campaignId: 1, label: 1, category: 1, amount: 1, spentOn: 1 })
        .sort({ spentOn: -1, _id: -1 })
        .limit(campaigns.length * EXPENSES_PER_CAMPAIGN)
        .lean()
    : [];
  return {
    at: new Date().toISOString(),
    user: { name: userName },
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      client: c.client,
      type: c.type,
      missionLabel: c.missionLabel,
      status: c.status,
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      budget: c.budget,
      spent: c.spent,
      warnAt: c.warnAt,
      expenses: rows
        .filter((e) => String(e.campaignId) === c.id)
        .slice(0, EXPENSES_PER_CAMPAIGN)
        .map((e) => ({ id: String(e._id), label: e.label, category: e.category, amount: e.amount, spentOn: dayString(e.spentOn) })),
    })),
  };
}
