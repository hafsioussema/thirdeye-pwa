import { describe, expect, it } from 'vitest';
import { committedOf, overviewTotals } from './overview';
import { annualBudgetSchema, createTransactionSchema, updateTransactionSchema } from './schemas';

describe('what a campaign holds of the annual budget', () => {
  it('is its budget while it runs, its spend if it went over', () => {
    expect(committedOf({ allocated: 10000, spent: 4000, closed: false })).toBe(10000);
    expect(committedOf({ allocated: 10000, spent: 12500, closed: false })).toBe(12500);
  });
  it('is only what it spent once archived: the rest goes back to the annual budget', () => {
    expect(committedOf({ allocated: 10000, spent: 7000, closed: true })).toBe(7000);
  });
});

describe('the annual view', () => {
  const campaigns = [
    { allocated: 20000, spent: 5000, closed: false },
    { allocated: 8000, spent: 6000, closed: true },
  ];
  const expenses = [
    { amount: 5000, campaign: true },
    { amount: 6000, campaign: true },
    { amount: 1500.5, campaign: false },
  ];

  it('budget - committed in campaigns - spent outside them = available', () => {
    const r = overviewTotals({ annual: 50000, campaigns, expenses });
    expect(r.committed).toBe(26000);
    expect(r.campaignSpent).toBe(11000);
    expect(r.offCampaignSpent).toBe(1500.5);
    expect(r.totalSpent).toBe(12500.5);
    expect(r.available).toBe(22499.5);
  });

  it('counts each envelope once: no "allocated" added up twice', () => {
    const r = overviewTotals({ annual: 50000, campaigns, expenses: [] });
    expect(r.committed).toBe(26000); // 20 000 + 6 000, never 50 000 + 28 000
  });

  it('goes below zero when the campaigns hold more than the budget', () => {
    expect(overviewTotals({ annual: 10000, campaigns, expenses }).available).toBe(-17500.5);
  });

  it('has nothing available without an annual budget', () => {
    expect(overviewTotals({ annual: null, campaigns, expenses }).available).toBeNull();
  });
});

describe('simpler entries', () => {
  const base = { amount: 10, category: 'autre', label: 'Taxi', date: '2026-11-07T00:00:00.000Z' };

  it('are an expense or an income, never a transfer', () => {
    expect(createTransactionSchema.safeParse({ ...base, type: 'expense' }).success).toBe(true);
    expect(createTransactionSchema.safeParse({ ...base, type: 'transfer' }).success).toBe(false);
  });

  it('have no approval step: no status when created, only "validated" for an old pending one', () => {
    expect(createTransactionSchema.safeParse({ ...base, type: 'expense', status: 'pending' }).success).toBe(false);
    expect(updateTransactionSchema.safeParse({ status: 'validated' }).success).toBe(true);
    expect(updateTransactionSchema.safeParse({ status: 'rejected' }).success).toBe(false);
  });

  it('the annual budget is a year and an amount', () => {
    expect(annualBudgetSchema.safeParse({ year: 2026, amount: 120000 }).success).toBe(true);
    expect(annualBudgetSchema.safeParse({ year: 2026, amount: -1 }).success).toBe(false);
    expect(annualBudgetSchema.safeParse({ year: 26, amount: 1 }).success).toBe(false);
  });
});
