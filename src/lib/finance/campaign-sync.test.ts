import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { EXPENSE_CATEGORIES } from '@/lib/campaigns/types';
import { DEFAULT_EXPENSE_CATEGORIES } from '@/models/ExpenseCategory';
import { envelopeChanges, MULTI_REGION, mirrorChanges, mirrorFields, regionOf } from './campaign-sync';

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const campaign = {
  _id: new Types.ObjectId(),
  name: 'Lancement été',
  budget: 12000,
  startsAt: day('2026-11-10'),
  endsAt: day('2026-11-30'),
  archivedAt: null,
  createdBy: new Types.ObjectId(),
};
const envelope = {
  _id: new Types.ObjectId(),
  campaignId: campaign._id,
  name: campaign.name,
  allocatedAmount: campaign.budget,
  startDate: campaign.startsAt,
  endDate: campaign.endsAt,
  status: 'active' as const,
  spentAmount: 0,
};

describe('campaign envelope', () => {
  it('takes name, budget, dates and region from a campaign that has none yet', () => {
    expect(envelopeChanges(campaign)).toEqual({ name: campaign.name, region: null, allocatedAmount: 12000, startDate: campaign.startsAt, endDate: campaign.endsAt });
    expect(envelopeChanges(campaign, undefined, 'Sfax')).toMatchObject({ region: 'Sfax' });
  });

  it("follows the region of the campaign's stands", () => {
    expect(envelopeChanges(campaign, envelope, 'Tunis')).toEqual({ region: 'Tunis' });
    expect(envelopeChanges(campaign, { ...envelope, region: 'Tunis' }, 'Tunis')).toBeNull();
    expect(envelopeChanges(campaign, { ...envelope, region: 'Tunis' }, null)).toEqual({ region: null }); // its stands were cancelled
  });

  it('has nothing to change when it already matches', () => {
    expect(envelopeChanges(campaign, envelope)).toBeNull();
  });

  it('follows a new budget and a new end day only', () => {
    expect(envelopeChanges({ ...campaign, budget: 15000, endsAt: day('2026-12-05') }, envelope)).toEqual({ allocatedAmount: 15000, endDate: day('2026-12-05') });
  });

  it('is closed once the campaign is archived, and stays so', () => {
    const archived = { ...campaign, archivedAt: new Date() };
    expect(envelopeChanges(archived, envelope)).toEqual({ status: 'closed' });
    expect(envelopeChanges(archived, { ...envelope, status: 'closed' })).toBeNull();
  });

  it('keeps "exceeded" (set by the threshold check) on an open campaign', () => {
    expect(envelopeChanges(campaign, { ...envelope, status: 'exceeded' })).toBeNull();
  });
});

describe('regionOf', () => {
  it('is the city its stands share, ignoring case and spaces', () => {
    expect(regionOf(['Sfax', ' sfax ', 'SFAX'])).toBe('Sfax');
  });
  it('is "Plusieurs régions" across cities, null without any stand', () => {
    expect(regionOf(['Tunis', 'Sousse'])).toBe(MULTI_REGION);
    expect(regionOf([])).toBeNull();
    expect(regionOf(['  '])).toBeNull();
  });
});

describe('campaign expense mirror', () => {
  const allocationId = new Types.ObjectId();
  const expense = {
    _id: new Types.ObjectId(),
    campaignId: campaign._id,
    category: 'espaces' as const,
    label: 'Stand Carrefour La Marsa',
    amount: 1800.5,
    spentOn: day('2026-11-12'),
    reference: 'RES-1234',
    createdBy: campaign.createdBy,
  };

  it('is a validated expense filed in the campaign envelope', () => {
    expect(mirrorFields(expense, allocationId)).toEqual({
      allocationId, campaignId: campaign._id, type: 'expense', amount: 1800.5, category: 'espaces',
      label: expense.label, date: expense.spentOn, reference: 'RES-1234', status: 'validated',
    });
  });

  it('does not exist for a 0 TND expense (a transaction is always positive)', () => {
    expect(mirrorFields({ ...expense, amount: 0 }, allocationId)).toBeNull();
  });

  it('only updates what changed on the expense', () => {
    const want = mirrorFields(expense, allocationId)!;
    const current = { _id: new Types.ObjectId(), campaignExpenseId: expense._id, ...want };
    expect(mirrorChanges(want, current)).toBeNull();
    expect(mirrorChanges({ ...want, amount: 2000, reference: null }, current)).toEqual({ amount: 2000, reference: null });
  });

  it('is validated again if someone changed its status', () => {
    const want = mirrorFields(expense, allocationId)!;
    expect(mirrorChanges(want, { _id: new Types.ObjectId(), campaignExpenseId: expense._id, ...want, status: 'rejected' })).toEqual({ status: 'validated' });
  });
});

describe('categories', () => {
  it('every campaign expense category is a Finance category, so the breakdown shows its name', () => {
    const codes = new Set(DEFAULT_EXPENSE_CATEGORIES.map((c) => c.code));
    for (const c of EXPENSE_CATEGORIES) expect(codes).toContain(c);
  });
});
