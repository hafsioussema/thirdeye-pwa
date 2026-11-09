import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
import { audit } from '@/lib/auth/audit';
import { ExpenseCategory, DEFAULT_EXPENSE_CATEGORIES, MERGED_EXPENSE_CATEGORIES, type ExpenseCategoryDoc } from '@/models/ExpenseCategory';
import { BudgetAllocation, type BudgetAllocationDoc } from '@/models/BudgetAllocation';
import { Transaction, type TransactionDoc } from '@/models/Transaction';
import { checkAllocationThresholds, checkAnnualBudgets, normalizeThresholds } from './alerts';
import {
  sumTnd,
  percentOf,
  normalizeTnd,
  type CategoryView,
  type BudgetAllocationView,
  type TransactionView,
  type FinanceSummaryView,
  type RegionalBudgetSummary,
  type TeamBudgetSummary,
  type CategoryExpenseSummary,
  type CampaignBudgetLine,
} from './types';
import { committedOf, overviewTotals } from './overview';
import { cleanName, openReceipt, removeReceipts, saveReceipt, sniffType } from '@/lib/campaigns/receipt-store';
import { RECEIPT_MAX_BYTES } from '@/lib/campaigns/types';

/** Helpers to convert docs to public safe views */
export function toCategoryView(doc: ExpenseCategoryDoc): CategoryView {
  return {
    id: String(doc._id),
    code: doc.code,
    name: doc.name,
    description: doc.description ?? null,
    color: doc.color ?? null,
    icon: doc.icon ?? null,
    isDefault: doc.isDefault,
    isActive: doc.isActive,
  };
}

export function toAllocationView(doc: BudgetAllocationDoc): BudgetAllocationView {
  const allocated = doc.allocatedAmount || 0;
  const spent = doc.spentAmount || 0;
  const remaining = sumTnd([allocated, -spent]);
  const percent = percentOf(spent, allocated);

  return {
    id: String(doc._id),
    name: doc.name,
    type: doc.type,
    region: doc.region ?? null,
    teamId: doc.teamId ? String(doc.teamId) : null,
    teamName: doc.teamName ?? null,
    campaignId: doc.campaignId ? String(doc.campaignId) : null,
    categoryCode: doc.categoryCode ?? null,
    allocatedAmount: allocated,
    spentAmount: spent,
    remainingAmount: remaining,
    consumptionPercent: percent,
    startDate: doc.startDate.toISOString(),
    endDate: doc.endDate.toISOString(),
    alertThresholds: normalizeThresholds(doc.alertThresholds),
    triggeredThresholds: doc.triggeredThresholds ?? [],
    alertsTriggered: {
      at80: doc.alertsTriggered?.at80 ?? false,
      at90: doc.alertsTriggered?.at90 ?? false,
      at100: doc.alertsTriggered?.at100 ?? false,
      lastAlertAt: doc.alertsTriggered?.lastAlertAt ? doc.alertsTriggered.lastAlertAt.toISOString() : null,
    },
    status: doc.status,
    notes: doc.notes ?? null,
    annualYear: doc.annualYear ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toTransactionView(doc: TransactionDoc, allocationName?: string, categoryName?: string): TransactionView {
  return {
    id: String(doc._id),
    allocationId: doc.allocationId ? String(doc.allocationId) : null,
    allocationName: allocationName ?? null,
    campaignId: doc.campaignId ? String(doc.campaignId) : null,
    fromCampaign: Boolean(doc.campaignExpenseId),
    type: doc.type,
    amount: doc.amount,
    currency: doc.currency || 'TND',
    category: doc.category,
    categoryName: categoryName || doc.category,
    label: doc.label,
    description: doc.description ?? null,
    date: doc.date.toISOString(),
    region: doc.region ?? null,
    teamId: doc.teamId ? String(doc.teamId) : null,
    teamName: doc.teamName ?? null,
    reference: doc.reference ?? null,
    paymentMethod: doc.paymentMethod ?? null,
    receipt: doc.receipt
      ? {
          name: doc.receipt.name,
          type: doc.receipt.type,
          size: doc.receipt.size,
          hasFile: !!doc.receipt.fileId,
        }
      : null,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  };
}

/* =========================================================================
   1. EXPENSE CATEGORIES
   ========================================================================= */

let defaultsSeeded: Promise<void> | null = null;

async function seedDefaultCategories(): Promise<void> {
  await Promise.all(
    DEFAULT_EXPENSE_CATEGORIES.map(async ({ code, ...display }) => {
      try {
        // Keyed on the unique index (companyId, code) so concurrent callers never double-insert. System rows are ours:
        // their name, description, colour and icon follow the code.
        await ExpenseCategory.updateOne(
          { companyId: null, code },
          { $set: { ...display, isDefault: true, isActive: true }, $setOnInsert: { code, companyId: null } },
          { upsert: true },
        );
      } catch (err) {
        // Two upserts racing on the same key: the other one won, the row exists.
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }),
  );
  await mergeDuplicateCategories();
}

/**
 * Moves what used the former duplicate system categories (MERGED_EXPENSE_CATEGORIES) to the category they became:
 * transactions (code and category id) and envelopes, then removes the old system rows. Idempotent: once done, every
 * query matches nothing. A company's own categories are never touched.
 */
async function mergeDuplicateCategories(): Promise<void> {
  const merged = Object.entries(MERGED_EXPENSE_CATEGORIES);
  const targets = await ExpenseCategory.find({ companyId: null, code: { $in: merged.map(([, to]) => to) } }, { code: 1 }).lean();
  const idOf = new Map(targets.map((c) => [c.code, c._id]));
  let moved = 0;
  for (const [from, to] of merged) {
    const [trx, alloc] = await Promise.all([
      Transaction.updateMany({ category: from }, { $set: { category: to, categoryId: idOf.get(to) ?? null } }),
      BudgetAllocation.updateMany({ categoryCode: from }, { $set: { categoryCode: to } }),
    ]);
    moved += trx.modifiedCount + alloc.modifiedCount;
  }
  const { deletedCount } = await ExpenseCategory.deleteMany({ companyId: null, isDefault: true, code: { $in: merged.map(([from]) => from) } });
  if (moved || deletedCount) audit('finance.categories_merged', { moved, removed: deletedCount });
}

export function ensureDefaultCategories(): Promise<void> {
  defaultsSeeded ??= seedDefaultCategories().catch((err) => {
    defaultsSeeded = null; // retry on next call
    throw err;
  });
  return defaultsSeeded;
}

export async function listCategories(actor: Principal): Promise<CategoryView[]> {
  await ensureDefaultCategories();
  const rows = await ExpenseCategory.find({
    $and: [
      {
        $or: [
          { isDefault: true },
          { companyId: actor.id },
        ],
      },
      { isActive: true },
    ],
  }).sort({ isDefault: -1, name: 1 }).lean();

  return rows.map(toCategoryView);
}

export async function createCategory(
  actor: Principal,
  input: { code: string; name: string; description?: string; color?: string; icon?: string },
): Promise<CategoryView> {
  const normalizedCode = input.code.toLowerCase().trim();
  const existing = await ExpenseCategory.findOne({
    $and: [
      { code: normalizedCode },
      { $or: [{ isDefault: true }, { companyId: actor.id }] },
    ],
  });
  if (existing) {
    throw new HttpError(409, 'Une catégorie avec ce code existe déjà', 'CATEGORY_EXISTS');
  }

  const created = await ExpenseCategory.create({
    code: normalizedCode,
    name: input.name.trim(),
    description: input.description?.trim(),
    color: input.color?.trim() || '#3B82F6',
    icon: input.icon?.trim() || 'Tag',
    companyId: actor.id,
    isDefault: false,
    isActive: true,
    createdBy: actor.id,
  });

  audit('finance.category_created', { actorId: actor.id, code: normalizedCode });
  return toCategoryView(created);
}

export async function updateCategory(
  actor: Principal,
  categoryId: string,
  input: { name?: string; description?: string | null; color?: string; icon?: string; isActive?: boolean },
): Promise<CategoryView> {
  if (!Types.ObjectId.isValid(categoryId)) throw new HttpError(404, 'Catégorie introuvable');

  const cat = await ExpenseCategory.findOne({
    $and: [{ _id: categoryId }, { companyId: actor.id }, { isDefault: false }],
  });
  if (!cat) throw new HttpError(404, 'Catégorie introuvable ou modification non autorisée');

  if (input.name !== undefined) cat.name = input.name.trim();
  if (input.description !== undefined) cat.description = input.description?.trim() ?? null;
  if (input.color !== undefined) cat.color = input.color.trim();
  if (input.icon !== undefined) cat.icon = input.icon.trim();
  if (input.isActive !== undefined) cat.isActive = input.isActive;

  await cat.save();
  audit('finance.category_updated', { actorId: actor.id, categoryId });
  return toCategoryView(cat);
}

export async function deleteCategory(actor: Principal, categoryId: string): Promise<void> {
  if (!Types.ObjectId.isValid(categoryId)) throw new HttpError(404, 'Catégorie introuvable');

  const cat = await ExpenseCategory.findOne({
    $and: [{ _id: categoryId }, { companyId: actor.id }, { isDefault: false }],
  });
  if (!cat) throw new HttpError(404, 'Catégorie introuvable ou catégorie système non supprimable');

  // Verify no active transactions use this category code
  const used = await Transaction.exists({ companyId: actor.id, category: cat.code });
  if (used) {
    throw new HttpError(400, 'Cette catégorie est utilisée par des transactions existantes', 'CATEGORY_IN_USE');
  }

  await ExpenseCategory.deleteOne({ _id: cat._id });
  audit('finance.category_deleted', { actorId: actor.id, categoryId });
}

/* =========================================================================
   2. BUDGET ALLOCATIONS (BY REGION, TEAM, CAMPAIGN)
   ========================================================================= */

export async function listAllocations(
  actor: Principal,
  query?: { type?: string; region?: string; teamName?: string; status?: string },
): Promise<BudgetAllocationView[]> {
  const filter: Record<string, unknown>[] = [{ companyId: actor.id }];

  if (query?.type) filter.push({ type: query.type });
  if (query?.region) filter.push({ region: query.region });
  if (query?.teamName) filter.push({ teamName: query.teamName });
  if (query?.status) filter.push({ status: query.status });

  const rows = await BudgetAllocation.find({ $and: filter }).sort({ startDate: -1, createdAt: -1 }).lean();
  return rows.map(toAllocationView);
}

export async function getAllocation(actor: Principal, id: string): Promise<BudgetAllocationView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Allocation introuvable');

  const row = await BudgetAllocation.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  }).lean();
  if (!row) throw new HttpError(404, 'Allocation introuvable');

  return toAllocationView(row);
}

export async function createAllocation(
  actor: Principal,
  input: {
    name: string;
    type: 'region' | 'team' | 'campaign' | 'category' | 'general';
    region?: string;
    teamId?: string;
    teamName?: string;
    campaignId?: string;
    categoryCode?: string;
    allocatedAmount: number;
    startDate: string;
    endDate: string;
    alertThresholds?: number[];
    notes?: string;
  },
): Promise<BudgetAllocationView> {
  // Envelopes per region, team or category are gone: one annual budget (setAnnualBudget), campaigns draw from it.
  if (input.type === 'campaign') throw campaignOwned('allocation');
  throw new HttpError(410, "Les enveloppes manuelles n'existent plus : définissez le budget annuel, les campagnes y puisent.", 'ENVELOPES_REMOVED');
}

/** The calendar year as stored on an annual budget: 1 January 00:00 to 31 December 23:59:59.999, UTC. */
export const yearBounds = (year: number) => ({
  startDate: new Date(Date.UTC(year, 0, 1)),
  endDate: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)),
});

/**
 * Sets the company's budget for a year (created on first use). Every validated expense of that year counts against it,
 * campaign spending included, with the usual threshold alerts.
 */
export async function setAnnualBudget(actor: Principal, input: { year: number; amount: number; alertThresholds?: number[] }): Promise<BudgetAllocationView> {
  const { startDate, endDate } = yearBounds(input.year);
  const set: Record<string, unknown> = { allocatedAmount: normalizeTnd(input.amount) };
  if (input.alertThresholds) set.alertThresholds = normalizeThresholds(input.alertThresholds);
  const row = await BudgetAllocation.findOneAndUpdate(
    { companyId: actor.id, annualYear: input.year },
    {
      $set: set,
      $setOnInsert: {
        companyId: actor.id,
        annualYear: input.year,
        name: `Budget annuel ${input.year}`,
        type: 'general',
        startDate,
        endDate,
        spentAmount: 0,
        triggeredThresholds: [],
        status: 'active',
        createdBy: actor.id,
        ...(input.alertThresholds ? {} : { alertThresholds: normalizeThresholds() }),
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  await checkAllocationThresholds(row!._id, actor.id);
  audit('finance.annual_budget_set', { actorId: actor.id, year: input.year, amount: input.amount });
  return toAllocationView((await BudgetAllocation.findById(row!._id).lean())!);
}

/** Last year's annual budget and what was spent against it, to suggest this year's amount (null when none was set). */
export async function annualBudgetHints(actor: Principal, year: number): Promise<{ lastYearBudget: number | null; lastYearSpent: number | null }> {
  const prev = await BudgetAllocation.findOne({ companyId: actor.id, annualYear: year - 1 }, { allocatedAmount: 1, spentAmount: 1 }).lean();
  return { lastYearBudget: prev?.allocatedAmount ?? null, lastYearSpent: prev ? prev.spentAmount ?? 0 : null };
}

export async function updateAllocation(
  actor: Principal,
  id: string,
  input: {
    name?: string;
    allocatedAmount?: number;
    region?: string | null;
    teamName?: string | null;
    startDate?: string;
    endDate?: string;
    alertThresholds?: number[];
    status?: 'active' | 'closed' | 'exceeded';
    notes?: string | null;
  },
): Promise<BudgetAllocationView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Allocation introuvable');

  const alloc = await BudgetAllocation.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  });
  if (!alloc) throw new HttpError(404, 'Allocation introuvable');
  // A campaign envelope follows its campaign: only its alert thresholds and notes are Finance's to change.
  const followsCampaign = (['name', 'allocatedAmount', 'region', 'teamName', 'startDate', 'endDate', 'status'] as const).some((k) => input[k] !== undefined);
  if (isCampaignEnvelope(alloc) && followsCampaign) throw campaignOwned('allocation');
  // The annual budget always covers its whole year: its amount and thresholds go through setAnnualBudget.
  if (alloc.annualYear && (['name', 'region', 'teamName', 'startDate', 'endDate', 'status'] as const).some((k) => input[k] !== undefined)) {
    throw new HttpError(409, 'Le budget annuel couvre toute son année : modifiez seulement son montant ou ses seuils.', 'ANNUAL_BUDGET');
  }

  if (input.name !== undefined) alloc.name = input.name.trim();
  if (input.allocatedAmount !== undefined) alloc.allocatedAmount = normalizeTnd(input.allocatedAmount);
  if (input.region !== undefined) alloc.region = input.region?.trim() ?? null;
  if (input.teamName !== undefined) alloc.teamName = input.teamName?.trim() ?? null;
  if (input.startDate !== undefined) alloc.startDate = new Date(input.startDate);
  if (input.endDate !== undefined) alloc.endDate = new Date(input.endDate);
  if (input.alertThresholds !== undefined) alloc.alertThresholds = normalizeThresholds(input.alertThresholds);
  if (input.status !== undefined) alloc.status = input.status;
  if (input.notes !== undefined) alloc.notes = input.notes?.trim() ?? null;

  await alloc.save();
  await checkAllocationThresholds(alloc._id, actor.id);
  audit('finance.allocation_updated', { actorId: actor.id, allocationId: id });

  const refreshed = await BudgetAllocation.findById(alloc._id).lean();
  return toAllocationView(refreshed!);
}

export async function deleteAllocation(actor: Principal, id: string): Promise<void> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Allocation introuvable');

  const alloc = await BudgetAllocation.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  });
  if (!alloc) throw new HttpError(404, 'Allocation introuvable');
  if (isCampaignEnvelope(alloc)) throw campaignOwned('allocation');

  // Check if any transactions are tied to this allocation
  const transactionsCount = await Transaction.countDocuments({ allocationId: alloc._id });
  if (transactionsCount > 0) {
    throw new HttpError(400, 'Impossible de supprimer une allocation contenant des transactions', 'ALLOCATION_HAS_TRANSACTIONS');
  }

  await BudgetAllocation.deleteOne({ _id: alloc._id });
  audit('finance.allocation_deleted', { actorId: actor.id, allocationId: id });
}

/* =========================================================================
   3. TRANSACTIONS & RECEIPTS
   ========================================================================= */

/**
 * Campaign envelopes and the transactions mirroring campaign expenses belong to the campaign
 * (src/lib/finance/campaign-sync.ts): Finance shows them but changes go through the campaign, so both stay equal.
 */
const isCampaignEnvelope = (a: Pick<BudgetAllocationDoc, 'type' | 'campaignId'>) => a.type === 'campaign' && Boolean(a.campaignId);

function campaignOwned(what: 'allocation' | 'transaction'): HttpError {
  return what === 'allocation'
    ? new HttpError(409, "Cette enveloppe suit sa campagne : modifiez son nom, son budget ou ses dates depuis la page de la campagne.", 'ALLOCATION_FROM_CAMPAIGN')
    : new HttpError(409, "Cette dépense vient d'une campagne : ajoutez-la, modifiez-la ou supprimez-la depuis la page de la campagne.", 'TRANSACTION_FROM_CAMPAIGN');
}

/** A closed envelope is frozen: no transaction can be added to it, changed or removed. */
async function assertAllocationOpen(allocationId: Types.ObjectId | null | undefined, companyId: string): Promise<void> {
  if (!allocationId) return;
  const closed = await BudgetAllocation.exists({ _id: allocationId, companyId, status: 'closed' });
  if (closed) throw new HttpError(409, 'Cette allocation budgétaire est clôturée', 'ALLOCATION_CLOSED');
}

export async function listTransactions(
  actor: Principal,
  query?: {
    allocationId?: string;
    campaignId?: string;
    category?: string;
    type?: string;
    region?: string;
    teamName?: string;
    startDate?: string;
    endDate?: string;
    /** true: only what was spent outside campaigns (campaign expenses are listed on their campaign). */
    offCampaign?: boolean;
    limit?: number;
  },
): Promise<TransactionView[]> {
  const filter: Record<string, unknown>[] = [{ companyId: actor.id }];
  if (query?.offCampaign) filter.push({ campaignExpenseId: null }); // null or absent: not mirrored from a campaign

  if (query?.allocationId && Types.ObjectId.isValid(query.allocationId)) {
    filter.push({ allocationId: new Types.ObjectId(query.allocationId) });
  }
  if (query?.campaignId && Types.ObjectId.isValid(query.campaignId)) {
    filter.push({ campaignId: new Types.ObjectId(query.campaignId) });
  }
  if (query?.category) filter.push({ category: query.category.toLowerCase().trim() });
  if (query?.type) filter.push({ type: query.type });
  if (query?.region) filter.push({ region: query.region });
  if (query?.teamName) filter.push({ teamName: query.teamName });
  if (query?.startDate) filter.push({ date: { $gte: new Date(query.startDate) } });
  if (query?.endDate) filter.push({ date: { $lte: new Date(query.endDate) } });

  const limit = Math.min(Math.max(query?.limit || 100, 1), 500);
  const rows = await Transaction.find({ $and: filter })
    .sort({ date: -1, createdAt: -1 })
    .limit(limit)
    .populate<{ allocationId: BudgetAllocationDoc | null }>('allocationId', 'name')
    .lean();

  return rows.map(fromPopulated);
}

/** A transaction read with `.populate('allocationId', 'name')`: put the id back and pass the name alongside. */
function fromPopulated(
  row: Omit<TransactionDoc, 'allocationId'> & { allocationId: Pick<BudgetAllocationDoc, '_id' | 'name'> | null },
): TransactionView {
  const { allocationId: allocation, ...rest } = row;
  return toTransactionView({ ...rest, allocationId: allocation?._id ?? null }, allocation?.name);
}

export async function getTransaction(actor: Principal, id: string): Promise<TransactionView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Transaction introuvable');

  const row = await Transaction.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  })
    .populate<{ allocationId: BudgetAllocationDoc | null }>('allocationId', 'name')
    .lean();
  if (!row) throw new HttpError(404, 'Transaction introuvable');

  return fromPopulated(row);
}

export async function createTransaction(
  actor: Principal,
  input: {
    allocationId?: string;
    campaignId?: string;
    type: 'expense' | 'income';
    amount: number;
    category: string;
    label: string;
    description?: string;
    date: string;
    region?: string;
    teamName?: string;
    reference?: string;
    paymentMethod?: 'virement' | 'cheque' | 'especes' | 'carte';
  },
): Promise<TransactionView> {
  // Campaign spend is entered on the campaign, which mirrors it here.
  if (input.campaignId) throw campaignOwned('transaction');
  let allocationDoc: BudgetAllocationDoc | null = null;
  if (input.allocationId) {
    if (!Types.ObjectId.isValid(input.allocationId)) throw new HttpError(400, 'ID allocation invalide');
    allocationDoc = await BudgetAllocation.findOne({
      $and: [{ _id: input.allocationId }, { companyId: actor.id }],
    });
    if (!allocationDoc) throw new HttpError(404, 'Allocation budgétaire introuvable');
    if (isCampaignEnvelope(allocationDoc)) throw campaignOwned('transaction');
    if (allocationDoc.status === 'closed') {
      throw new HttpError(409, 'Cette allocation budgétaire est clôturée', 'ALLOCATION_CLOSED');
    }
  }

  const categoryCode = input.category.toLowerCase().trim();
  const categoryDoc = await ExpenseCategory.findOne({
    $and: [
      { code: categoryCode },
      { $or: [{ isDefault: true }, { companyId: actor.id }] },
    ],
  });

  const transaction = await Transaction.create({
    companyId: actor.id,
    allocationId: allocationDoc ? allocationDoc._id : null,
    campaignId: input.campaignId ? new Types.ObjectId(input.campaignId) : null,
    type: input.type,
    amount: normalizeTnd(input.amount),
    currency: 'TND',
    category: categoryCode,
    categoryId: categoryDoc ? categoryDoc._id : null,
    label: input.label.trim(),
    description: input.description?.trim() || null,
    date: new Date(input.date),
    region: input.region?.trim() || (allocationDoc?.region ?? null),
    teamName: input.teamName?.trim() || (allocationDoc?.teamName ?? null),
    reference: input.reference?.trim() || null,
    paymentMethod: input.paymentMethod || null,
    status: 'validated', // an entry is recorded when it happened: no approval step
    createdBy: actor.id,
  });
  await checkAnnualBudgets(actor.id, [transaction.date]);

  // If tied to an allocation, recalculate spent amount and trigger threshold alerts
  if (allocationDoc) {
    await checkAllocationThresholds(allocationDoc._id, actor.id);
  }

  audit('finance.transaction_created', {
    actorId: actor.id,
    transactionId: String(transaction._id),
    type: input.type,
    amount: input.amount,
  });

  return toTransactionView(transaction, allocationDoc?.name, categoryDoc?.name);
}

export async function updateTransaction(
  actor: Principal,
  id: string,
  input: {
    amount?: number;
    category?: string;
    label?: string;
    description?: string | null;
    date?: string;
    region?: string | null;
    teamName?: string | null;
    reference?: string | null;
    paymentMethod?: 'virement' | 'cheque' | 'especes' | 'carte' | null;
    /** Only to validate an entry left "pending" from before (there is no approval step any more). */
    status?: 'validated';
  },
): Promise<TransactionView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Transaction introuvable');

  const trx = await Transaction.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  });
  if (!trx) throw new HttpError(404, 'Transaction introuvable');
  if (trx.campaignExpenseId) throw campaignOwned('transaction');
  await assertAllocationOpen(trx.allocationId, actor.id);
  const before = trx.date;

  if (input.amount !== undefined) trx.amount = normalizeTnd(input.amount);
  if (input.category !== undefined) trx.category = input.category.toLowerCase().trim();
  if (input.label !== undefined) trx.label = input.label.trim();
  if (input.description !== undefined) trx.description = input.description?.trim() ?? null;
  if (input.date !== undefined) trx.date = new Date(input.date);
  if (input.region !== undefined) trx.region = input.region?.trim() ?? null;
  if (input.teamName !== undefined) trx.teamName = input.teamName?.trim() ?? null;
  if (input.reference !== undefined) trx.reference = input.reference?.trim() ?? null;
  if (input.paymentMethod !== undefined) trx.paymentMethod = input.paymentMethod ?? null;
  if (input.status !== undefined) trx.status = input.status;

  await trx.save();

  if (trx.allocationId) {
    await checkAllocationThresholds(trx.allocationId, actor.id);
  }
  await checkAnnualBudgets(actor.id, [before, trx.date]);

  audit('finance.transaction_updated', { actorId: actor.id, transactionId: id });
  return toTransactionView(trx);
}

export async function deleteTransaction(actor: Principal, id: string): Promise<void> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Transaction introuvable');

  const trx = await Transaction.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  });
  if (!trx) throw new HttpError(404, 'Transaction introuvable');
  if (trx.campaignExpenseId) throw campaignOwned('transaction');
  await assertAllocationOpen(trx.allocationId, actor.id);

  if (trx.receipt?.fileId) {
    await removeReceipts([trx.receipt.fileId]);
  }

  const allocId = trx.allocationId;
  await Transaction.deleteOne({ _id: trx._id });

  if (allocId) {
    await checkAllocationThresholds(allocId, actor.id);
  }
  await checkAnnualBudgets(actor.id, [trx.date]);

  audit('finance.transaction_deleted', { actorId: actor.id, transactionId: id });
}

export async function attachTransactionReceipt(actor: Principal, id: string, file: File): Promise<TransactionView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Transaction introuvable');

  const trx = await Transaction.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  });
  if (!trx) throw new HttpError(404, 'Transaction introuvable');
  if (trx.campaignExpenseId) throw campaignOwned('transaction'); // its receipt lives on the campaign expense

  if (file.size > RECEIPT_MAX_BYTES) {
    throw new HttpError(413, 'Le fichier justificatif dépasse la taille maximale autorisée (5 Mo)', 'RECEIPT_TOO_LARGE');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffType(bytes);
  if (!type) {
    throw new HttpError(415, 'Le justificatif doit être une image (JPEG, PNG, WebP) ou un document PDF', 'RECEIPT_TYPE');
  }

  const name = cleanName(file.name);
  const fileId = await saveReceipt(bytes, name, type);

  // If previous receipt existed, cleanup
  if (trx.receipt?.fileId) {
    await removeReceipts([trx.receipt.fileId]);
  }

  trx.receipt = {
    fileId,
    name,
    type,
    size: bytes.byteLength,
  };
  await trx.save();

  audit('finance.receipt_attached', { actorId: actor.id, transactionId: id, type, size: bytes.byteLength });
  return toTransactionView(trx);
}

export async function getTransactionReceipt(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Transaction introuvable');

  const trx = await Transaction.findOne({
    $and: [{ _id: id }, { companyId: actor.id }],
  });
  if (!trx?.receipt?.fileId) throw new HttpError(404, 'Justificatif introuvable');

  return {
    ...trx.receipt,
    stream: openReceipt(trx.receipt.fileId),
  };
}

/* =========================================================================
   4. FINANCIAL SUMMARY & DASHBOARD
   ========================================================================= */

/** Optional reporting window; both bounds are inclusive. */
export interface FinancePeriod {
  from?: Date;
  to?: Date;
}

/** Allocations whose validity overlaps the period. */
function allocationPeriodFilter(period?: FinancePeriod): Record<string, unknown>[] {
  const f: Record<string, unknown>[] = [];
  if (period?.to) f.push({ startDate: { $lte: period.to } });
  if (period?.from) f.push({ endDate: { $gte: period.from } });
  return f;
}

/** Transactions dated inside the period. */
function transactionPeriodFilter(period?: FinancePeriod): Record<string, unknown>[] {
  const f: Record<string, unknown>[] = [];
  if (period?.from) f.push({ date: { $gte: period.from } });
  if (period?.to) f.push({ date: { $lte: period.to } });
  return f;
}

/** Validated expense total per allocation id, from the given transactions. */
function spentByAllocation(expenses: Pick<TransactionDoc, 'allocationId' | 'amount'>[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of expenses) {
    if (!t.allocationId) continue;
    const key = String(t.allocationId);
    map.set(key, sumTnd([map.get(key) ?? 0, t.amount]));
  }
  return map;
}

/**
 * Finance at a glance for a period (this calendar year by default): the annual budget, what the campaigns hold of it,
 * what was spent outside them and what is left; then where the money went, by region, team and category.
 * Regions and teams are read from the expenses (or their campaign), never from envelopes of their own.
 */
export async function getFinanceSummary(actor: Principal, period?: FinancePeriod): Promise<FinanceSummaryView> {
  await ensureDefaultCategories();
  const year = (period?.from ?? period?.to ?? new Date()).getUTCFullYear();
  const bounds = yearBounds(year);
  // No period: this calendar year (the Finance page). A period, even empty (the PDF report, all history), as given.
  const window: FinancePeriod = period ?? { from: bounds.startDate, to: bounds.endDate };

  const [allocations, transactions, categories] = await Promise.all([
    BudgetAllocation.find({ $and: [{ companyId: actor.id }, ...allocationPeriodFilter(window)] }).lean(),
    Transaction.find({ $and: [{ companyId: actor.id }, ...transactionPeriodFilter(window)] }).sort({ date: -1 }).lean(),
    ExpenseCategory.find({ $or: [{ isDefault: true }, { companyId: actor.id }] }).lean(),
  ]);
  const categoryNameMap = new Map<string, string>(categories.map((c) => [c.code, c.name]));

  // Only validated entries count (entries left "pending" from before wait to be validated).
  const expenseTrx = transactions.filter((t) => t.type === 'expense' && t.status === 'validated');
  const incomeTrx = transactions.filter((t) => t.type === 'income' && t.status === 'validated');
  const spentMap = spentByAllocation(expenseTrx);
  const spentOf = (a: { _id: Types.ObjectId }) => spentMap.get(String(a._id)) ?? 0;

  const annuals = allocations.filter((a) => a.annualYear);
  const envelopes = allocations.filter((a) => isCampaignEnvelope(a));
  const legacy = allocations.filter((a) => !a.annualYear && !isCampaignEnvelope(a));
  const annualAmount = annuals.length ? sumTnd(annuals.map((a) => a.allocatedAmount)) : null;

  const campaigns: CampaignBudgetLine[] = envelopes.map((a) => {
    const line = { allocated: a.allocatedAmount, spent: spentOf(a), closed: a.status === 'closed' };
    return {
      allocationId: String(a._id),
      campaignId: String(a.campaignId),
      name: a.name,
      region: a.region ?? null,
      ...line,
      committed: committedOf(line),
      percent: percentOf(line.spent, line.allocated),
    };
  }).sort((x, y) => y.committed - x.committed);

  const totals = overviewTotals({
    annual: annualAmount,
    campaigns,
    expenses: expenseTrx.map((t) => ({ amount: t.amount, campaign: Boolean(t.campaignExpenseId || t.campaignId) })),
  });
  const totalExpenses = totals.totalSpent;
  const totalIncome = sumTnd(incomeTrx.map((t) => t.amount));
  const totalAllocated = annualAmount ?? totals.committed;

  // Breakdowns: "allocated" = what the campaigns of the region (team) hold; spent = every expense found there.
  const envelopeOf = new Map(allocations.map((a) => [String(a._id), a]));
  const committedById = new Map(campaigns.map((c) => [c.allocationId, c.committed]));
  type Row = { allocated: number; spent: number; count: number };
  const add = (map: Map<string, Row>, key: string, allocated: number, spent: number, count = 0) => {
    const r = map.get(key) ?? { allocated: 0, spent: 0, count: 0 };
    map.set(key, { allocated: sumTnd([r.allocated, allocated]), spent: sumTnd([r.spent, spent]), count: r.count + count });
  };
  const regionMap = new Map<string, Row>();
  const teamMap = new Map<string, Row>();
  for (const a of envelopes) {
    if (a.region) add(regionMap, a.region, committedById.get(String(a._id)) ?? 0, 0, 1);
    if (a.teamName) add(teamMap, a.teamName, committedById.get(String(a._id)) ?? 0, 0, 1);
  }
  for (const t of expenseTrx) {
    const env = t.allocationId ? envelopeOf.get(String(t.allocationId)) : undefined;
    add(regionMap, t.region || env?.region || 'Non attribué', 0, t.amount);
    const team = t.teamName || env?.teamName;
    if (team) add(teamMap, team, 0, t.amount);
  }
  const rowsOf = (map: Map<string, Row>) =>
    [...map.entries()]
      .map(([key, r]) => ({ key, allocated: r.allocated, spent: r.spent, remaining: sumTnd([r.allocated, -r.spent]), percent: percentOf(r.spent, r.allocated), allocationsCount: r.count }))
      .sort((x, y) => y.spent - x.spent);
  const regions: RegionalBudgetSummary[] = rowsOf(regionMap).map(({ key, ...r }) => ({ region: key, ...r }));
  const teams: TeamBudgetSummary[] = rowsOf(teamMap).map(({ key, ...r }) => ({ teamName: key, ...r }));

  const catExpenseMap = new Map<string, number>();
  for (const t of expenseTrx) catExpenseMap.set(t.category, sumTnd([catExpenseMap.get(t.category) ?? 0, t.amount]));
  const catSummaries: CategoryExpenseSummary[] = [...catExpenseMap.entries()]
    .map(([code, spent]) => ({
      category: code,
      categoryName: categoryNameMap.get(code) || code,
      totalSpent: spent,
      percentageOfTotal: totalExpenses > 0 ? Math.round((spent / totalExpenses) * 1000) / 10 : 0,
    }))
    .sort((x, y) => y.totalSpent - x.totalSpent);

  const alertCount = allocations.filter(
    (a) => (a.triggeredThresholds?.length ?? 0) > 0 || a.alertsTriggered?.at80 || a.alertsTriggered?.at90 || a.alertsTriggered?.at100,
  ).length;

  // The annual budget's spend is every expense of its year (what checkAllocationThresholds stores, computed fresh).
  const annual = annuals.find((a) => a.annualYear === year) ?? null;
  return {
    totalAllocated,
    totalExpenses,
    totalIncome,
    remainingBalance: sumTnd([totalAllocated, -totalExpenses]),
    globalConsumptionPercent: percentOf(totalExpenses, totalAllocated),
    alertCount,
    regions,
    teams,
    categories: catSummaries,
    recentTransactions: transactions.slice(0, 10).map((t) => toTransactionView(t, undefined, categoryNameMap.get(t.category))),
    overview: {
      year,
      annual: annual ? toAllocationView({ ...annual, spentAmount: totalExpenses }) : null,
      committed: totals.committed,
      campaignSpent: totals.campaignSpent,
      offCampaignSpent: totals.offCampaignSpent,
      available: totals.available,
      campaigns,
      legacyEnvelopes: legacy.map((a) => toAllocationView({ ...a, spentAmount: spentOf(a) })),
    },
  };
}

/** Max journal lines in the PDF report; the report says when the journal was cut. */
export const REPORT_MAX_TRANSACTIONS = 500;

export interface FinancialReport {
  summary: FinanceSummaryView;
  /** Allocations overlapping the period, `spentAmount` restricted to the period's validated expenses. */
  allocations: BudgetAllocationView[];
  /** Every transaction of the period (newest first), capped at REPORT_MAX_TRANSACTIONS. */
  transactions: TransactionView[];
  transactionsTruncated: boolean;
}

export async function getFinancialReport(actor: Principal, period?: FinancePeriod): Promise<FinancialReport> {
  const summary = await getFinanceSummary(actor, period);

  const [allocations, transactions, categories] = await Promise.all([
    BudgetAllocation.find({ $and: [{ companyId: actor.id }, ...allocationPeriodFilter(period)] })
      .sort({ startDate: -1, createdAt: -1 })
      .lean(),
    Transaction.find({ $and: [{ companyId: actor.id }, ...transactionPeriodFilter(period)] })
      .sort({ date: -1, createdAt: -1 })
      .limit(REPORT_MAX_TRANSACTIONS + 1)
      .lean(),
    ExpenseCategory.find({ $or: [{ isDefault: true }, { companyId: actor.id }] }).lean(),
  ]);

  const categoryNames = new Map<string, string>(categories.map((c) => [c.code, c.name]));
  const allocationNames = new Map<string, string>(allocations.map((a) => [String(a._id), a.name]));
  const truncated = transactions.length > REPORT_MAX_TRANSACTIONS;
  const journal = transactions.slice(0, REPORT_MAX_TRANSACTIONS);

  // With a period, an allocation's spend must only count that period: recompute it from the period's expenses.
  let spent: Map<string, number> | null = null;
  if (period?.from || period?.to) {
    const expenses = await Transaction.find({
      $and: [
        { companyId: actor.id },
        { allocationId: { $in: allocations.map((a) => a._id) } },
        { type: 'expense' },
        { status: 'validated' },
        ...transactionPeriodFilter(period),
      ],
    })
      .select('allocationId amount')
      .lean();
    spent = spentByAllocation(expenses);
  }

  return {
    summary,
    allocations: allocations.map((a) =>
      toAllocationView(spent ? { ...a, spentAmount: spent.get(String(a._id)) ?? 0 } : a),
    ),
    transactions: journal.map((t) =>
      toTransactionView(
        t,
        t.allocationId ? allocationNames.get(String(t.allocationId)) : undefined,
        categoryNames.get(t.category),
      ),
    ),
    transactionsTruncated: truncated,
  };
}
