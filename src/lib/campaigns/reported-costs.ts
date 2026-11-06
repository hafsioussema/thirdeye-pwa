import { Types } from 'mongoose';
import { Campaign } from '@/models/Campaign';
import { CampaignExpense } from '@/models/CampaignExpense';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { audit } from '../auth/audit';
import { HttpError } from '../http/errors';
import { type ExpenseCategory, type ExpenseSource, normalizeTnd } from './types';

// The one door through which other modules put real costs on a campaign (an accepted stand, promoters' days, a
// delivery tour). Each cost is identified by its source and the source's own id (`sourceRef`): reporting it again
// updates it instead of adding it twice. The brand sees these costs in its expenses but can't edit or delete them:
// they change in their module, which reports again (or removes them). Finance follows through syncCampaignFinance.

export type ReportedCost = {
  source: Exclude<ExpenseSource, 'manual'>;
  /** The reporting module's id for this cost (booking id, tour id, promoter + week...). */
  sourceRef: string;
  category: ExpenseCategory;
  label: string;
  /** TND, up to 3 decimals. */
  amount: number;
  spentOn: Date;
  /** Invoice or receipt number, when there is one. */
  reference?: string;
};

/**
 * Records (or updates) a cost another module reports for a campaign. Returns the expense id. 404 when the campaign
 * doesn't exist, 409 `CAMPAIGN_ARCHIVED` when it is archived (its money is closed).
 */
export async function recordReportedCost(campaignId: string | Types.ObjectId, cost: ReportedCost): Promise<string> {
  const campaign = await Campaign.findById(campaignId, { companyId: 1, archivedAt: 1 }).lean();
  if (!campaign) throw new HttpError(404, 'Not Found');
  if (campaign.archivedAt) throw new HttpError(409, 'Campaign is archived: its expenses are read-only', 'CAMPAIGN_ARCHIVED');
  const key = { campaignId: campaign._id, source: cost.source, sourceRef: cost.sourceRef };
  const fields = {
    category: cost.category,
    label: cost.label.slice(0, 120),
    amount: normalizeTnd(cost.amount),
    spentOn: cost.spentOn,
    ...(cost.reference && { reference: cost.reference.slice(0, 60) }),
  };
  const upsert = () =>
    CampaignExpense.findOneAndUpdate(
      key,
      { $set: fields, $setOnInsert: { companyId: campaign.companyId, createdBy: campaign.companyId } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).lean();
  // Two reports of the same cost at once: the unique index keeps one; the second update then finds it.
  const row = await upsert().catch((e: unknown) => {
    if ((e as { code?: number }).code === 11000) return upsert();
    throw e;
  });
  audit('campaign.cost_reported', { campaignId: String(campaign._id), source: cost.source, sourceRef: cost.sourceRef, amount: fields.amount });
  await syncCampaignFinance(campaign.companyId, campaign._id);
  return String(row!._id);
}

/** Removes a cost its module reported earlier (cancelled booking, tour cancelled...). No-op when it isn't there. */
export async function removeReportedCost(campaignId: string | Types.ObjectId, source: ReportedCost['source'], sourceRef: string): Promise<void> {
  const row = await CampaignExpense.findOneAndDelete({ campaignId: new Types.ObjectId(String(campaignId)), source, sourceRef }).lean();
  if (!row) return;
  audit('campaign.cost_removed', { campaignId: String(campaignId), source, sourceRef });
  await syncCampaignFinance(row.companyId, row.campaignId);
}
