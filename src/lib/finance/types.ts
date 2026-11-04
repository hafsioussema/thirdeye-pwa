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
}
