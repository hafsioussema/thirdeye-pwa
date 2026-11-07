import { sumTnd, percentOf, normalizeTnd } from '@/lib/campaigns/types';
import type { AllocationType, AllocationStatus } from '@/models/BudgetAllocation';
import type { TransactionType, TransactionStatus, PaymentMethod } from '@/models/Transaction';

export { sumTnd, percentOf, normalizeTnd };

export interface CategoryView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface BudgetAllocationView {
  id: string;
  name: string;
  type: AllocationType;
  region: string | null;
  teamId: string | null;
  teamName: string | null;
  campaignId: string | null;
  categoryCode: string | null;
  allocatedAmount: number;
  spentAmount: number;
  remainingAmount: number;
  consumptionPercent: number;
  startDate: string;
  endDate: string;
  alertThresholds: number[];
  /** Thresholds currently crossed and already notified. */
  triggeredThresholds: number[];
  alertsTriggered: {
    at80: boolean;
    at90: boolean;
    at100: boolean;
    lastAlertAt: string | null;
  };
  status: AllocationStatus;
  notes: string | null;
  /** The year of the company's annual budget; null (or absent) on any other allocation. */
  annualYear?: number | null;
  createdAt: string;
}

export interface TransactionView {
  id: string;
  allocationId: string | null;
  allocationName?: string | null;
  campaignId: string | null;
  /** Mirrors a campaign expense: read-only in Finance, changed from the campaign. */
  fromCampaign: boolean;
  type: TransactionType;
  amount: number;
  currency: string;
  category: string;
  categoryName?: string;
  label: string;
  description: string | null;
  date: string;
  region: string | null;
  teamId: string | null;
  teamName: string | null;
  reference: string | null;
  paymentMethod: PaymentMethod | null;
  receipt: {
    name: string;
    type: string;
    size: number;
    hasFile: boolean;
  } | null;
  status: TransactionStatus;
  createdAt: string;
}

export interface RegionalBudgetSummary {
  region: string;
  allocated: number;
  spent: number;
  remaining: number;
  percent: number;
  allocationsCount: number;
}

export interface TeamBudgetSummary {
  teamName: string;
  allocated: number;
  spent: number;
  remaining: number;
  percent: number;
  allocationsCount: number;
}

export interface CategoryExpenseSummary {
  category: string;
  categoryName: string;
  totalSpent: number;
  percentageOfTotal: number;
}

export interface FinanceSummaryView {
  totalAllocated: number;
  totalExpenses: number;
  totalIncome: number;
  remainingBalance: number;
  globalConsumptionPercent: number;
  alertCount: number;
  regions: RegionalBudgetSummary[];
  teams: TeamBudgetSummary[];
  categories: CategoryExpenseSummary[];
  recentTransactions: TransactionView[];
  /** The annual view (budget, committed to campaigns, spent outside them, available). Absent in old callers. */
  overview?: BudgetOverview;
}

/** A campaign as Finance shows it: its envelope, what it spent and what it holds of the annual budget. */
export interface CampaignBudgetLine {
  allocationId: string;
  campaignId: string;
  name: string;
  region: string | null;
  allocated: number;
  spent: number;
  /** What it takes from the annual budget: its budget while open (or its spend if higher), its spend once closed. */
  committed: number;
  closed: boolean;
  percent: number;
}

export interface BudgetOverview {
  year: number;
  annual: BudgetAllocationView | null;
  committed: number;
  campaignSpent: number;
  offCampaignSpent: number;
  /** annual - committed - spent outside campaigns: what can still be promised. null without an annual budget. */
  available: number | null;
  campaigns: CampaignBudgetLine[];
  /** Envelopes per region, team or category made before the annual budget. Their spend still counts. */
  legacyEnvelopes: BudgetAllocationView[];
}
