import { type AnyBulkWriteOperation, Types } from 'mongoose';
import { Campaign } from '@/models/Campaign';
import { CampaignExpense, type CampaignExpenseDoc } from '@/models/CampaignExpense';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { audit } from '../auth/audit';
import { HttpError } from '../http/errors';
import { isRealDay, toDay } from '../teams/days';
import { removeReceipts } from './receipt-store';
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
  if (!campaign) throw new HttpError(404, 'Introuvable');
  if (campaign.archivedAt) throw new HttpError(409, 'Campagne archivée : ses dépenses sont en lecture seule', 'CAMPAIGN_ARCHIVED');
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

/** A cost as a module lists them for a campaign: its stable id there, and what it is. `spentOn` as YYYY-MM-DD. */
export type ListedCost = { id: string; category: ExpenseCategory; label: string; amount: number; spentOn: string };

/**
 * Makes the campaign's expenses from `source` exactly the costs that module lists now: new ids are added, changed ones
 * updated (an amount can be corrected later), ids no longer listed removed (a piece found again, a tour reopened).
 * Writes, and updates Finance, only when something changed. An archived campaign is left as it is (its money is
 * closed). Returns whether anything changed.
 */
export async function syncReportedCosts(campaignId: string | Types.ObjectId, source: ReportedCost['source'], costs: ListedCost[]): Promise<boolean> {
  const campaign = await Campaign.findById(campaignId, { companyId: 1, archivedAt: 1 }).lean();
  if (!campaign || campaign.archivedAt) return false;
  const existing = await CampaignExpense.find({ campaignId: campaign._id, source }, { sourceRef: 1, category: 1, label: 1, amount: 1, spentOn: 1, receipt: 1 }).lean();
  const byRef = new Map(existing.map((e) => [e.sourceRef ?? '', e]));
  const listed = costs.filter((c) => c.id && isRealDay(c.spentOn) && c.amount >= 0);
  const wanted = new Set(listed.map((c) => c.id));

  const same = (e: Pick<CampaignExpenseDoc, 'category' | 'label' | 'amount' | 'spentOn'>, f: { category: string; label: string; amount: number; spentOn: Date }) =>
    e.category === f.category && e.label === f.label && e.amount === f.amount && e.spentOn.getTime() === f.spentOn.getTime();

  const ops: AnyBulkWriteOperation<CampaignExpenseDoc>[] = [];
  let upserts = 0;
  for (const c of listed) {
    const fields = { category: c.category, label: c.label.slice(0, 120), amount: normalizeTnd(c.amount), spentOn: toDay(c.spentOn) };
    const current = byRef.get(c.id);
    if (current && same(current, fields)) continue;
    upserts++;
    ops.push({
      updateOne: {
        filter: { campaignId: campaign._id, source, sourceRef: c.id },
        update: { $set: fields, $setOnInsert: { companyId: campaign.companyId, createdBy: campaign.companyId } },
        upsert: true,
      },
    });
  }
  const gone = existing.filter((e) => e.sourceRef && !wanted.has(e.sourceRef));
  if (gone.length) ops.push({ deleteMany: { filter: { _id: { $in: gone.map((g) => g._id) } } } });
  if (!ops.length) return false;

  try {
    await CampaignExpense.bulkWrite(ops, { ordered: false });
  } catch (e) {
    // Two pages reading the budget at once both insert the same new cost: the unique index keeps one, which is fine.
    if ((e as { code?: number }).code !== 11000) throw e;
  }
  const receipts = gone.flatMap((g) => (g.receipt ? [g.receipt.fileId] : []));
  if (receipts.length) await removeReceipts(receipts);
  audit('campaign.costs_synced', { campaignId: String(campaign._id), source, upserted: upserts, removed: gone.length });
  await syncCampaignFinance(campaign.companyId, campaign._id);
  return true;
}

/** Removes a cost its module reported earlier (cancelled booking, tour cancelled...). No-op when it isn't there. */
export async function removeReportedCost(campaignId: string | Types.ObjectId, source: ReportedCost['source'], sourceRef: string): Promise<void> {
  const row = await CampaignExpense.findOneAndDelete({ campaignId: new Types.ObjectId(String(campaignId)), source, sourceRef }).lean();
  if (!row) return;
  audit('campaign.cost_removed', { campaignId: String(campaignId), source, sourceRef });
  await syncCampaignFinance(row.companyId, row.campaignId);
}
