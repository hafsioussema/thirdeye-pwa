// Shared by the model, the schemas and client components: no server-only imports here.

/** The kinds of field mission a campaign runs. A fixed list for now; it can become a collection later. */
export const CAMPAIGN_TYPES = ['degustation', 'vente_directe', 'animation', 'lancement_produit', 'street_marketing'] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];

export const CAMPAIGN_STATUSES = ['draft', 'planned', 'active', 'finished', 'archived'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Planned and active campaigns: the ones whose budget is engaged. */
export const isEngaged = (c: { status: CampaignStatus }) => c.status === 'planned' || c.status === 'active';

/** Budget lines: what an expense pays for, and how the planned budget can be split. */
export const EXPENSE_CATEGORIES = ['espaces', 'promoteurs', 'materiel', 'logistique', 'autre'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** ok below 80 % of the budget, warning from 80 % up to the budget, over past it. */
export const BUDGET_ALERTS = ['ok', 'warning', 'over'] as const;
export type BudgetAlert = (typeof BUDGET_ALERTS)[number];
export const WARNING_RATIO = 0.8;

/** Money is summed in millimes (integers) and rounded back, so 0.1 + 0.2 never shows as 0.30000000000000004. */
export const sumTnd = (amounts: number[]) => amounts.reduce((s, a) => s + Math.round(a * 1000), 0) / 1000;

/** Spent / budget in %, one decimal. */
export const percentOf = (spent: number, budget: number) => (budget > 0 ? Math.round((spent / budget) * 1000) / 10 : 0);

/** ok below 80 % of the budget, warning from 80 % up to the budget, over past it. */
export function alertFor(spent: number, budget: number): BudgetAlert {
  if (spent > budget) return 'over';
  return spent >= budget * WARNING_RATIO ? 'warning' : 'ok';
}
