import { z } from 'zod';
import { ALLOCATION_TYPES, ALLOCATION_STATUSES } from '@/models/BudgetAllocation';
import { TRANSACTION_TYPES, TRANSACTION_STATUSES, PAYMENT_METHODS } from '@/models/Transaction';

// Strict object validators for API mutations
export const createCategorySchema = z.strictObject({
  code: z.string().min(2).max(50).regex(/^[a-z0-9_-]+$/i, 'Le code doit contenir des caractères alphanumériques'),
  name: z.string().min(2).max(80),
  description: z.string().max(250).optional(),
  color: z.string().max(30).optional(),
  icon: z.string().max(30).optional(),
});

export const updateCategorySchema = z.strictObject({
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(250).nullable().optional(),
  color: z.string().max(30).optional(),
  icon: z.string().max(30).optional(),
  isActive: z.boolean().optional(),
});

export const createAllocationSchema = z.strictObject({
  name: z.string().min(2).max(100),
  type: z.enum(ALLOCATION_TYPES),
  region: z.string().max(60).optional(),
  teamId: z.string().regex(/^[a-f\d]{24}$/i, 'ID équipe invalide').optional(),
  teamName: z.string().max(80).optional(),
  campaignId: z.string().regex(/^[a-f\d]{24}$/i, 'ID campagne invalide').optional(),
  categoryCode: z.string().max(50).optional(),
  allocatedAmount: z.number().min(0),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  alertThresholds: z.array(z.number().min(1).max(100)).optional(),
  notes: z.string().max(500).optional(),
});

export const updateAllocationSchema = z.strictObject({
  name: z.string().min(2).max(100).optional(),
  allocatedAmount: z.number().min(0).optional(),
  region: z.string().max(60).nullable().optional(),
  teamName: z.string().max(80).nullable().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  alertThresholds: z.array(z.number().min(1).max(100)).optional(),
  status: z.enum(ALLOCATION_STATUSES).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export const createTransactionSchema = z.strictObject({
  allocationId: z.string().regex(/^[a-f\d]{24}$/i, 'ID allocation invalide').optional(),
  campaignId: z.string().regex(/^[a-f\d]{24}$/i, 'ID campagne invalide').optional(),
  // No transfers: Finance tracks spending against the annual budget, not money moved between accounts.
  type: z.enum(['expense', 'income']),
  amount: z.number().min(0.001),
  category: z.string().min(2).max(50),
  label: z.string().min(2).max(150),
  description: z.string().max(500).optional(),
  date: z.string().datetime(),
  region: z.string().max(60).optional(),
  teamName: z.string().max(80).optional(),
  reference: z.string().max(80).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
}); // always recorded as validated: there is no approval step

export const updateTransactionSchema = z.strictObject({
  amount: z.number().min(0.001).optional(),
  category: z.string().min(2).max(50).optional(),
  label: z.string().min(2).max(150).optional(),
  description: z.string().max(500).nullable().optional(),
  date: z.string().datetime().optional(),
  region: z.string().max(60).nullable().optional(),
  teamName: z.string().max(80).nullable().optional(),
  reference: z.string().max(80).nullable().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
  // Only to validate an entry left "pending" from before.
  status: z.literal('validated').optional(),
});

/** The company's budget for a calendar year; every expense of that year counts against it. */
export const annualBudgetSchema = z.strictObject({
  year: z.number().int().min(2000).max(2100),
  amount: z.number().min(0).max(1_000_000_000),
  alertThresholds: z.array(z.number().min(1).max(100)).max(5).optional(),
});

// Response Schemas for Documentation
export const categoryResponse = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  color: z.string().nullable(),
  icon: z.string().nullable(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
});

export const allocationResponse = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(ALLOCATION_TYPES),
  region: z.string().nullable(),
  teamId: z.string().nullable(),
  teamName: z.string().nullable(),
  campaignId: z.string().nullable(),
  categoryCode: z.string().nullable(),
  allocatedAmount: z.number(),
  spentAmount: z.number(),
  remainingAmount: z.number(),
  consumptionPercent: z.number(),
  startDate: z.string(),
  endDate: z.string(),
  alertThresholds: z.array(z.number()),
  triggeredThresholds: z.array(z.number()),
  alertsTriggered: z.object({
    at80: z.boolean(),
    at90: z.boolean(),
    at100: z.boolean(),
    lastAlertAt: z.string().nullable(),
  }),
  status: z.enum(ALLOCATION_STATUSES),
  notes: z.string().nullable(),
  createdAt: z.string(),
});

export const transactionResponse = z.object({
  id: z.string(),
  allocationId: z.string().nullable(),
  allocationName: z.string().nullable().optional(),
  campaignId: z.string().nullable(),
  /** True when the transaction mirrors a campaign expense: read-only here, changed from the campaign. */
  fromCampaign: z.boolean(),
  type: z.enum(TRANSACTION_TYPES),
  amount: z.number(),
  currency: z.string(),
  category: z.string(),
  categoryName: z.string().optional(),
  label: z.string(),
  description: z.string().nullable(),
  date: z.string(),
  region: z.string().nullable(),
  teamId: z.string().nullable(),
  teamName: z.string().nullable(),
  reference: z.string().nullable(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable(),
  receipt: z.object({
    name: z.string(),
    type: z.string(),
    size: z.number(),
    hasFile: z.boolean(),
  }).nullable(),
  status: z.enum(TRANSACTION_STATUSES),
  createdAt: z.string(),
});

export const financeSummaryResponse = z.object({
  totalAllocated: z.number(),
  totalExpenses: z.number(),
  totalIncome: z.number(),
  remainingBalance: z.number(),
  globalConsumptionPercent: z.number(),
  alertCount: z.number(),
  regions: z.array(z.object({
    region: z.string(),
    allocated: z.number(),
    spent: z.number(),
    remaining: z.number(),
    percent: z.number(),
    allocationsCount: z.number(),
  })),
  teams: z.array(z.object({
    teamName: z.string(),
    allocated: z.number(),
    spent: z.number(),
    remaining: z.number(),
    percent: z.number(),
    allocationsCount: z.number(),
  })),
  categories: z.array(z.object({
    category: z.string(),
    categoryName: z.string(),
    totalSpent: z.number(),
    percentageOfTotal: z.number(),
  })),
  recentTransactions: z.array(transactionResponse),
});
