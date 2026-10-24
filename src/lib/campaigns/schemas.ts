import { z } from 'zod';
import { isRealDay } from '../teams/days';
import { FORECAST_STATUSES } from './forecast';
import { BUDGET_ALERTS, CAMPAIGN_STATUSES, CAMPAIGN_TYPES, EXPENSE_CATEGORIES, RECEIPT_TYPES, sumTnd } from './types';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

/** A calendar day, "YYYY-MM-DD". */
const day = z.string().refine(isRealDay, 'must be a real day as YYYY-MM-DD');

/** An amount in Tunisian dinars, up to 3 decimals (millimes). */
export const dinars = z
  .number()
  .positive()
  .max(1_000_000_000)
  .refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6, 'must have at most 3 decimals (millimes)');

const name = z.string().trim().min(2).max(80);
const client = z.string().trim().min(1).max(80);
const objective = z.string().trim().min(1).max(500);
const type = z.enum(CAMPAIGN_TYPES);
const category = z.enum(EXPENSE_CATEGORIES);

/** The planned budget split per category: each category at most once. The total is checked against the budget. */
export const allocations = z
  .array(z.strictObject({ category, amount: dinars }))
  .max(EXPENSE_CATEGORIES.length)
  .refine((a) => new Set(a.map((x) => x.category)).size === a.length, 'each category at most once');

const fitsBudget = (b: { budget?: number; allocations?: { amount: number }[] | null }) =>
  !b.budget || !b.allocations || sumTnd(b.allocations.map((a) => a.amount)) <= b.budget;

/** The brand never sends its own id: the owner is always the caller. New campaigns are drafts. */
export const createCampaignBody = z
  .strictObject({
    name,
    client: client.describe('Who the campaign is run for'),
    objective: objective.optional(),
    type,
    budget: dinars.describe('Planned budget in TND'),
    allocations: allocations.optional().describe('Optional split of the budget per category; the total may not exceed the budget'),
    startsAt: day,
    endsAt: day.describe('Last day, inclusive'),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' })
  .refine(fitsBudget, { path: ['allocations'], message: 'total may not exceed the budget' });

/**
 * Any subset of the fields; `objective: null` and `allocations: null` clear them. Dates, the budget (never below what
 * is already spent) and the allocations are checked against the stored values in the service.
 */
export const updateCampaignBody = z
  .strictObject({
    name: name.optional(),
    client: client.optional(),
    objective: objective.nullable().optional(),
    type: type.optional(),
    budget: dinars.optional(),
    allocations: allocations.nullable().optional(),
    startsAt: day.optional(),
    endsAt: day.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to update' })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' })
  .refine(fitsBudget, { path: ['allocations'], message: 'total may not exceed the budget' });

export const listCampaignsQuery = z.strictObject({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  type: type.optional(),
  q: z.string().trim().min(1).max(80).optional().describe('Searches the name and the client'),
});

const label = z.string().trim().min(1).max(120);
const reference = z.string().trim().min(1).max(60);

/** An expense on one of the caller's campaigns. `spentOn` may not be in the future (checked in the service). */
export const createExpenseBody = z.strictObject({
  category,
  label,
  amount: dinars.describe('Amount in TND'),
  spentOn: day.describe('Day the money was spent; today or earlier'),
  reference: reference.optional().describe('Invoice or receipt number'),
});

/** Any subset of the fields; `reference: null` clears it. */
export const updateExpenseBody = z
  .strictObject({
    category: category.optional(),
    label: label.optional(),
    amount: dinars.optional(),
    spentOn: day.optional(),
    reference: reference.nullable().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to update' });

export const expenseParams = z.strictObject({ id: objectId, expenseId: objectId });

// Response shapes (documentation only). Keep in sync with toCampaign in service.ts and toExpense in expenses.ts.
export const campaignResponse = z.object({
  id: z.string(),
  name: z.string(),
  client: z.string(),
  objective: z.string().nullable(),
  type,
  budget: z.number().describe('Planned budget in TND'),
  allocations: z.array(z.object({ category, amount: z.number() })).describe('Budget split per category; empty when not split'),
  spent: z.number().describe('Total of the expenses in TND'),
  startsAt: z.string(),
  endsAt: z.string(),
  status: z.enum(CAMPAIGN_STATUSES),
  launchedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const campaignListResponse = z.array(campaignResponse);

export const expenseResponse = z.object({
  id: z.string(),
  category,
  label: z.string(),
  amount: z.number(),
  spentOn: z.string(),
  reference: z.string().nullable(),
  receipt: z
    .object({ name: z.string(), type: z.enum(RECEIPT_TYPES), size: z.number().describe('Bytes') })
    .nullable()
    .describe('The attached receipt, downloadable at .../expenses/{expenseId}/receipt; null when none'),
  createdAt: z.string(),
});

export const budgetResponse = z.object({
  campaign: campaignResponse,
  planned: z.number().describe('The budget in TND'),
  spent: z.number(),
  remaining: z.number().describe('Negative when the budget is exceeded'),
  percent: z.number().describe('Spent / planned, in %, rounded to one decimal'),
  alert: z.enum(BUDGET_ALERTS).describe('warning from 80 % of the budget, over past it'),
  categories: z.array(
    z.object({
      category,
      allocated: z.number().nullable().describe('null when the budget is not split for this category'),
      spent: z.number(),
      remaining: z.number().nullable(),
    }),
  ),
  expenses: z.array(expenseResponse).describe('Newest first'),
  forecast: z
    .object({
      status: z.enum(FORECAST_STATUSES).describe('not_enough_data below 2 expenses on 2 different days'),
      dailyRate: z.number().describe('Spending pace in TND per day (trend of the cumulative spend)'),
      projectedTotal: z.number().describe('Projected spend on the last day at this pace'),
      projectedPercent: z.number(),
      exhaustionDate: z.string().nullable().describe('Day the budget runs out at this pace, if before the end'),
      daysLeft: z.number(),
      basedOn: z.number().describe('Number of expenses used'),
    })
    .describe('Computed from the expenses, no AI'),
});

// Shared with client components (this file has no server-only imports).
export type CampaignView = z.infer<typeof campaignResponse>;
export type ExpenseView = z.infer<typeof expenseResponse>;
export type BudgetView = z.infer<typeof budgetResponse>;
export type CreateCampaignBody = z.infer<typeof createCampaignBody>;
export type UpdateCampaignBody = z.infer<typeof updateCampaignBody>;
export type ListCampaignsQuery = z.infer<typeof listCampaignsQuery>;
export type CreateExpenseBody = z.infer<typeof createExpenseBody>;
export type UpdateExpenseBody = z.infer<typeof updateExpenseBody>;
