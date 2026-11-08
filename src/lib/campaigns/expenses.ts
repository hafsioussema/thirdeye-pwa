import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import { Campaign, type CampaignDoc } from '@/models/Campaign';
import { CampaignExpense, type CampaignExpenseDoc } from '@/models/CampaignExpense';
import { CampaignSpace } from '@/models/CampaignSpace';
import { User } from '@/models/User';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { expireStaleContracts } from './contracts';
import { expenseWarnings } from './anomalies';
import { forecastBudget } from './forecast';
import { cleanName, openReceipt, removeReceipts, saveReceipt, sniffType } from './receipt-store';
import type { BudgetView, CheckExpenseBody, CreateExpenseBody, ExpenseCheckView, ExpenseView, UpdateExpenseBody } from './schemas';
import { findOwn, scopeFor, toCampaign, warnAtByCampaign } from './service';
import { alertFor, dayCount, estimateByCategory, EXPENSE_CATEGORIES, type ExpenseCategory, normalizeTnd, percentOf, RECEIPT_MAX_BYTES, sumTnd, withTaxes } from './types';
import { logisticsCosts, promoterCosts, promoterRates } from './providers';
import { syncReportedCosts } from './reported-costs';

function toExpense(e: CampaignExpenseDoc): ExpenseView {
  return {
    id: String(e._id),
    category: e.category,
    label: e.label,
    amount: e.amount,
    spentOn: dayString(e.spentOn),
    reference: e.reference ?? null,
    receipt: e.receipt ? { name: e.receipt.name, type: e.receipt.type, size: e.receipt.size } : null,
    source: e.source ?? 'manual',
    createdAt: e.createdAt.toISOString(),
  };
}

/**
 * Only expenses the brand typed can be changed or removed by hand: a cost reported by another module changes there.
 * 404 when it isn't the caller's, 409 `EXPENSE_REPORTED` for a reported cost.
 */
async function assertManual(company: Principal, campaignId: Types.ObjectId, expenseId: string) {
  const row = await CampaignExpense.findOne({ $and: [{ _id: expenseId, campaignId }, scopeFor(company)] }, { source: 1 }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  if (row.source && row.source !== 'manual') throw new HttpError(409, `Ce coût vient du module ${row.source} et se modifie là-bas`, 'EXPENSE_REPORTED');
}

/**
 * The budget picture of one campaign, from its expenses (passed newest first) and, when given, what it planned per
 * category (estimateByCategory).
 */
export function summarize(campaign: CampaignDoc, rows: CampaignExpenseDoc[], estimates?: Record<ExpenseCategory, number | null>, warnAt?: number): BudgetView {
  const spent = sumTnd(rows.map((r) => r.amount));
  const split = new Map((campaign.allocations ?? []).map((a) => [a.category, a.amount]));
  return {
    campaign: toCampaign(campaign, spent, warnAt),
    planned: campaign.budget,
    spent,
    remaining: sumTnd([campaign.budget, -spent]),
    percent: percentOf(spent, campaign.budget),
    alert: alertFor(spent, campaign.budget, warnAt),
    categories: EXPENSE_CATEGORIES.map((category) => {
      const inCategory = rows.filter((r) => r.category === category);
      const catSpent = sumTnd(inCategory.map((r) => r.amount));
      const reported = sumTnd(inCategory.filter((r) => r.source && r.source !== 'manual').map((r) => r.amount));
      const allocated = split.get(category) ?? null;
      return { category, allocated, estimated: estimates?.[category] ?? null, spent: catSpent, reported, remaining: allocated === null ? null : sumTnd([allocated, -catSpent]) };
    }),
    expenses: rows.map(toExpense),
    forecast: forecastBudget(campaign, rows, today()),
  };
}

/**
 * What the campaign planned per category: its stands still on (pending, negotiating, accepted: agreed price, else our
 * estimate), and its needs (promoters at the rate of the level asked, equipment) over its days.
 */
async function plannedOf(company: Principal, campaign: CampaignDoc) {
  const [spaces, dailyRate] = await Promise.all([
    CampaignSpace.find({ $and: [scopeFor(company), { campaignId: campaign._id, status: { $in: ['pending', 'negotiating', 'accepted'] } }] }, { agreedPrice: 1, estimatedPrice: 1 }).lean(),
    promoterRates.dailyRate(campaign.needs?.promoters.level ?? null),
  ]);
  return estimateByCategory({
    // Stored marketplace prices are HT; the budget is TTC.
    standPrices: spaces.flatMap((s) => { const p = s.agreedPrice ?? s.estimatedPrice; return p === null || p === undefined ? [] : [withTaxes(p)]; }),
    needs: campaign.needs ?? null,
    days: dayCount(dayString(campaign.startsAt), dayString(campaign.endsAt)),
    dailyRate,
  });
}

/** A campaign's expenses, always ANDed with the caller's scope. */
const expensesOf = (company: Principal, campaignId: Types.ObjectId) =>
  CampaignExpense.find({ $and: [scopeFor(company), { campaignId }] }).sort({ spentOn: -1, _id: -1 }).lean();

/**
 * Brings in the logistics module's real costs for the campaign (finished tours, repairs, losses) as read-only
 * expenses, before the budget is read. A logistics failure never breaks the budget: it is logged and the expenses
 * already recorded are shown.
 */
async function pullLogisticsCosts(company: Principal, campaign: CampaignDoc) {
  if (campaign.archivedAt) return;
  try {
    await syncReportedCosts(campaign._id, 'logistics', await logisticsCosts.forCampaign(company, String(campaign._id)));
  } catch (e) {
    console.error('Logistics costs could not be brought in', e instanceof Error ? e.name : 'unknown');
  }
}

/**
 * Brings in what the campaign's promoters cost so far (team module: days worked × the pay of their job offer) as
 * read-only "promoteurs" expenses, one per promoter, updated as they work more days. Dated today, or the campaign's
 * last day once it is over (so a finished campaign's costs stop moving). A team failure never breaks the budget.
 */
async function pullPromoterCosts(company: Principal, campaign: CampaignDoc) {
  if (campaign.archivedAt) return;
  try {
    const costs = await promoterCosts.forCampaign(company, String(campaign._id));
    // Their names, so the brand reads "Sarah Ben Ali : 3 jours travaillés" rather than an id.
    const ids = costs.filter((c) => Types.ObjectId.isValid(c.promoterId)).map((c) => c.promoterId);
    const names = new Map(ids.length ? (await User.find({ _id: { $in: ids } }, { name: 1 }).lean()).map((u) => [String(u._id), u.name]) : []);
    const now = today();
    const spentOn = dayString(campaign.endsAt < now ? campaign.endsAt : now);
    await syncReportedCosts(
      campaign._id,
      'promoters',
      costs
        .filter((c) => c.amount > 0)
        .map((c) => ({
          id: c.promoterId,
          category: 'promoteurs' as const,
          label: `${names.get(c.promoterId) ?? `Promoteur …${c.promoterId.slice(-4)}`} : ${c.days} jour${c.days > 1 ? 's' : ''} travaillé${c.days > 1 ? 's' : ''}`,
          amount: c.amount,
          spentOn,
        })),
    );
  } catch (e) {
    console.error('Promoter costs could not be brought in', e instanceof Error ? e.name : 'unknown');
  }
}

export async function getBudget(company: Principal, id: string): Promise<BudgetView> {
  const campaign = await findOwn(company, id);
  await expireStaleContracts(company, id);
  // One after the other: each sync updates Finance (syncCampaignFinance), which shouldn't run twice at once.
  await pullLogisticsCosts(company, campaign);
  await pullPromoterCosts(company, campaign);
  const [rows, estimates, warnAt] = await Promise.all([expensesOf(company, campaign._id), plannedOf(company, campaign), warnAtByCampaign(company, [campaign._id])]);
  return summarize(campaign, rows, estimates, warnAt.get(String(campaign._id)));
}

/** Expenses can't be added to, changed on or removed from an archived campaign. */
async function findOpen(company: Principal, id: string) {
  const campaign = await findOwn(company, id);
  if (campaign.archivedAt) throw new HttpError(409, 'Campagne archivée : ses dépenses sont en lecture seule', 'CAMPAIGN_ARCHIVED');
  return campaign;
}

const notInFuture = (spentOn: Date) => {
  if (spentOn > today()) throw new HttpError(400, "spentOn : doit être aujourd'hui ou avant");
};

/** Adds an expense and returns the campaign's new budget picture. Going over the budget is allowed, and flagged. */
export async function addExpense(company: Principal, id: string, b: CreateExpenseBody): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  // Sent again from the phone's offline queue (the first answer was lost): already there, nothing to add. Its id comes
  // back all the same, so the phone can still attach the receipt photo it kept for it.
  const sameBatch = async () => (b.batchId ? await CampaignExpense.findOne({ $and: [scopeFor(company), { batchId: b.batchId }] }, { _id: 1 }).lean() : null);
  const already = await sameBatch();
  if (already) return { ...(await getBudget(company, id)), addedId: String(already._id) };
  const spentOn = toDay(b.spentOn);
  notInFuture(spentOn);
  const row = await CampaignExpense.create({
    ...scopeFor(company),
    campaignId: campaign._id,
    category: b.category,
    label: b.label,
    amount: normalizeTnd(b.amount),
    spentOn,
    reference: b.reference,
    batchId: b.batchId,
    createdBy: company.id,
  }).catch((e: unknown) => {
    if (b.batchId && (e as { code?: number }).code === 11000) return null; // the same offline send, twice at once
    throw e;
  });
  if (!row) {
    const twin = await sameBatch();
    return { ...(await getBudget(company, id)), ...(twin && { addedId: String(twin._id) }) };
  }
  // The draft may have been deleted (or archived) meanwhile: back out instead of leaving an orphan.
  if (!(await Campaign.exists({ $and: [{ _id: campaign._id }, scopeFor(company), { archivedAt: null }] }))) {
    await CampaignExpense.deleteOne({ _id: row._id });
    throw new HttpError(409, "La campagne vient d'être archivée ou supprimée", 'CAMPAIGN_ARCHIVED');
  }
  audit('campaign.expense_added', { actorId: company.id, campaignId: id, expenseId: String(row._id), amount: b.amount });
  await syncCampaignFinance(company.id, campaign._id);
  return { ...(await getBudget(company, id)), addedId: String(row._id) };
}

export async function updateExpense(company: Principal, id: string, expenseId: string, b: UpdateExpenseBody): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  await assertManual(company, campaign._id, expenseId);
  const { reference, spentOn: day, ...rest } = b;
  const spentOn = day ? toDay(day) : undefined;
  if (spentOn) notInFuture(spentOn);
  const set = Object.fromEntries(Object.entries({ ...rest, spentOn, ...(reference && { reference }) }).filter(([, v]) => v !== undefined));
  const update: Record<string, unknown> = { $set: set };
  if (reference === null) update.$unset = { reference: 1 };
  const row = await CampaignExpense.findOneAndUpdate({ $and: [{ _id: expenseId, campaignId: campaign._id }, scopeFor(company)] }, update, { returnDocument: 'after', runValidators: true }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  audit('campaign.expense_updated', { actorId: company.id, campaignId: id, expenseId, fields: Object.keys(b) });
  await syncCampaignFinance(company.id, campaign._id);
  return getBudget(company, id);
}

export async function deleteExpense(company: Principal, id: string, expenseId: string): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  await assertManual(company, campaign._id, expenseId);
  const row = await CampaignExpense.findOneAndDelete({ $and: [{ _id: expenseId, campaignId: campaign._id }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  if (row.receipt) await removeReceipts([row.receipt.fileId]);
  audit('campaign.expense_deleted', { actorId: company.id, campaignId: id, expenseId });
  await syncCampaignFinance(company.id, campaign._id);
  return getBudget(company, id);
}

/** Past amounts read per category to find the brand's usual spend: the latest ones are enough for a median. */
const HISTORY_LIMIT = 200;

/**
 * Warnings for an expense about to be saved (nothing is written): a look-alike already on this campaign, or an amount
 * far above the brand's usual one in that category (src/lib/campaigns/anomalies.ts). When editing, the expense is
 * never compared with itself. 404 for a campaign that is not the caller's.
 */
export async function checkExpense(company: Principal, id: string, b: CheckExpenseBody): Promise<ExpenseCheckView> {
  const campaign = await findOwn(company, id);
  const notSelf = b.expenseId ? [{ _id: { $ne: new Types.ObjectId(b.expenseId) } }] : [];
  const [siblings, history] = await Promise.all([
    CampaignExpense.find({ $and: [scopeFor(company), { campaignId: campaign._id }, ...notSelf] }, { label: 1, amount: 1, spentOn: 1, reference: 1 }).lean(),
    CampaignExpense.find({ $and: [scopeFor(company), { category: b.category }, ...notSelf] }, { amount: 1 })
      .sort({ spentOn: -1, _id: -1 })
      .limit(HISTORY_LIMIT)
      .lean(),
  ]);
  const warnings = expenseWarnings(
    b,
    siblings.map((e) => ({ id: String(e._id), label: e.label, amount: e.amount, spentOn: dayString(e.spentOn), reference: e.reference ?? null })),
    history.map((e) => e.amount),
  );
  return { warnings };
}

/** One of the caller's expenses on that campaign, or 404. */
async function findExpense(company: Principal, campaignId: Types.ObjectId, expenseId: string) {
  const row = await CampaignExpense.findOne({ $and: [{ _id: expenseId, campaignId }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  return row;
}

/**
 * Attaches (or replaces) an expense's receipt: a JPEG, PNG, WebP or PDF up to 5 MB, typed from its own bytes.
 * 413 when too big, 415 for any other kind of file, 409 `CAMPAIGN_ARCHIVED` on an archived campaign.
 */
export async function attachReceipt(company: Principal, id: string, expenseId: string, file: File): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  const before = await findExpense(company, campaign._id, expenseId);
  if (file.size > RECEIPT_MAX_BYTES) throw new HttpError(413, 'Le justificatif dépasse 5 Mo', 'RECEIPT_TOO_LARGE');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffType(bytes);
  if (!type) throw new HttpError(415, 'Le justificatif doit être une image JPEG, PNG, WebP ou un PDF', 'RECEIPT_TYPE');
  const name = cleanName(file.name);
  const fileId = await saveReceipt(bytes, name, type);
  const row = await CampaignExpense.findOneAndUpdate(
    { $and: [{ _id: before._id }, scopeFor(company)] },
    { $set: { receipt: { fileId, name, type, size: bytes.byteLength } } },
  ).lean();
  // The expense may have been deleted meanwhile: don't leave the new file behind. Else drop the replaced one.
  const stale = row ? row.receipt?.fileId : fileId;
  if (stale) await removeReceipts([stale]);
  if (!row) throw new HttpError(404, 'Introuvable');
  audit('campaign.receipt_attached', { actorId: company.id, campaignId: id, expenseId, type, size: bytes.byteLength });
  return getBudget(company, id);
}

/** The receipt's metadata and bytes, for download. Readable on archived campaigns too. */
export async function getReceipt(company: Principal, id: string, expenseId: string) {
  const campaign = await findOwn(company, id);
  const { receipt } = await findExpense(company, campaign._id, expenseId);
  if (!receipt) throw new HttpError(404, 'Introuvable');
  return { ...receipt, stream: openReceipt(receipt.fileId) };
}

export async function removeReceipt(company: Principal, id: string, expenseId: string): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  const row = await CampaignExpense.findOneAndUpdate(
    { $and: [{ _id: expenseId, campaignId: campaign._id }, scopeFor(company), { receipt: { $exists: true } }] },
    { $unset: { receipt: 1 } },
  ).lean();
  if (!row?.receipt) throw new HttpError(404, 'Introuvable');
  await removeReceipts([row.receipt.fileId]);
  audit('campaign.receipt_removed', { actorId: company.id, campaignId: id, expenseId });
  return getBudget(company, id);
}
