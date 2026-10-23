import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import { Campaign, type CampaignDoc } from '@/models/Campaign';
import { CampaignExpense, type CampaignExpenseDoc } from '@/models/CampaignExpense';
import { type SpendingView, spendByCategory, weeklyCumulative } from './charts';
import { forecastBudget } from './forecast';
import type { BudgetView, CreateExpenseBody, ExpenseView, UpdateExpenseBody } from './schemas';
import { findOwn, scopeFor, toCampaign } from './service';
import { alertFor, EXPENSE_CATEGORIES, percentOf, sumTnd } from './types';

function toExpense(e: CampaignExpenseDoc): ExpenseView {
  return {
    id: String(e._id),
    category: e.category,
    label: e.label,
    amount: e.amount,
    spentOn: dayString(e.spentOn),
    reference: e.reference ?? null,
    createdAt: e.createdAt.toISOString(),
  };
}

/** The budget picture of one campaign, from its expenses (passed newest first). */
export function summarize(campaign: CampaignDoc, rows: CampaignExpenseDoc[]): BudgetView {
  const spent = sumTnd(rows.map((r) => r.amount));
  const split = new Map((campaign.allocations ?? []).map((a) => [a.category, a.amount]));
  return {
    campaign: toCampaign(campaign, spent),
    planned: campaign.budget,
    spent,
    remaining: sumTnd([campaign.budget, -spent]),
    percent: percentOf(spent, campaign.budget),
    alert: alertFor(spent, campaign.budget),
    categories: EXPENSE_CATEGORIES.map((category) => {
      const catSpent = sumTnd(rows.filter((r) => r.category === category).map((r) => r.amount));
      const allocated = split.get(category) ?? null;
      return { category, allocated, spent: catSpent, remaining: allocated === null ? null : sumTnd([allocated, -catSpent]) };
    }),
    expenses: rows.map(toExpense),
    forecast: forecastBudget(campaign, rows, today()),
  };
}

/** A campaign's expenses, always ANDed with the caller's scope. */
const expensesOf = (company: Principal, campaignId: Types.ObjectId) =>
  CampaignExpense.find({ $and: [scopeFor(company), { campaignId }] }).sort({ spentOn: -1, _id: -1 }).lean();

export async function getBudget(company: Principal, id: string): Promise<BudgetView> {
  const campaign = await findOwn(company, id);
  return summarize(campaign, await expensesOf(company, campaign._id));
}

/** Expenses can't be added to, changed on or removed from an archived campaign. */
async function findOpen(company: Principal, id: string) {
  const campaign = await findOwn(company, id);
  if (campaign.archivedAt) throw new HttpError(409, 'Campaign is archived: its expenses are read-only', 'CAMPAIGN_ARCHIVED');
  return campaign;
}

const notInFuture = (spentOn: Date) => {
  if (spentOn > today()) throw new HttpError(400, 'spentOn: must be today or earlier');
};

/** Adds an expense and returns the campaign's new budget picture. Going over the budget is allowed, and flagged. */
export async function addExpense(company: Principal, id: string, b: CreateExpenseBody): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  const spentOn = toDay(b.spentOn);
  notInFuture(spentOn);
  const row = await CampaignExpense.create({
    ...scopeFor(company),
    campaignId: campaign._id,
    category: b.category,
    label: b.label,
    amount: b.amount,
    spentOn,
    reference: b.reference,
    createdBy: company.id,
  });
  // The draft may have been deleted (or archived) meanwhile: back out instead of leaving an orphan.
  if (!(await Campaign.exists({ $and: [{ _id: campaign._id }, scopeFor(company), { archivedAt: null }] }))) {
    await CampaignExpense.deleteOne({ _id: row._id });
    throw new HttpError(409, 'Campaign was just archived or deleted', 'CAMPAIGN_ARCHIVED');
  }
  audit('campaign.expense_added', { actorId: company.id, campaignId: id, expenseId: String(row._id), amount: b.amount });
  return getBudget(company, id);
}

export async function updateExpense(company: Principal, id: string, expenseId: string, b: UpdateExpenseBody): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  const { reference, spentOn: day, ...rest } = b;
  const spentOn = day ? toDay(day) : undefined;
  if (spentOn) notInFuture(spentOn);
  const set = Object.fromEntries(Object.entries({ ...rest, spentOn, ...(reference && { reference }) }).filter(([, v]) => v !== undefined));
  const update: Record<string, unknown> = { $set: set };
  if (reference === null) update.$unset = { reference: 1 };
  const row = await CampaignExpense.findOneAndUpdate({ $and: [{ _id: expenseId, campaignId: campaign._id }, scopeFor(company)] }, update, { new: true, runValidators: true }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  audit('campaign.expense_updated', { actorId: company.id, campaignId: id, expenseId, fields: Object.keys(b) });
  return getBudget(company, id);
}

export async function deleteExpense(company: Principal, id: string, expenseId: string): Promise<BudgetView> {
  const campaign = await findOpen(company, id);
  const res = await CampaignExpense.deleteOne({ $and: [{ _id: expenseId, campaignId: campaign._id }, scopeFor(company)] });
  if (res.deletedCount === 0) throw new HttpError(404, 'Not Found');
  audit('campaign.expense_deleted', { actorId: company.id, campaignId: id, expenseId });
  return getBudget(company, id);
}

/** The dashboard charts for the given campaigns of the caller: cumulative spend per week and spend per category. */
export async function spendingOf(company: Principal, campaignIds: string[]): Promise<SpendingView> {
  const ids = campaignIds.map((id) => new Types.ObjectId(id));
  const rows = ids.length
    ? await CampaignExpense.find({ $and: [scopeFor(company), { campaignId: { $in: ids } }] }, { amount: 1, category: 1, spentOn: 1 }).lean()
    : [];
  return { weekly: weeklyCumulative(rows, today()), byCategory: spendByCategory(rows) };
}
