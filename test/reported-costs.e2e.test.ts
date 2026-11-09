import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { DELETE as deleteExpenseRoute, PATCH as updateExpenseRoute } from '@/app/api/campaigns/[id]/expenses/[expenseId]/route';
import { GET as budgetRoute } from '@/app/api/campaigns/[id]/budget/route';
import { Role } from '@/lib/auth/roles';
import { recordReportedCost, removeReportedCost, syncReportedCosts } from '@/lib/campaigns/reported-costs';
import { connectDb } from '@/lib/db';
import { addDays, today } from '@/lib/teams/days';
import { Campaign } from '@/models/Campaign';
import { CampaignExpense } from '@/models/CampaignExpense';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function brandWithCampaign() {
  const u = await makeUser(Role.COMPANY, { hired: true });
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email: u.email, password: PASSWORD } })).status).toBe(200);
  const campaign = await Campaign.create({
    companyId: u._id, name: 'Rentrée', client: 'Client', objective: 'ventes', type: 'degustation', budget: 5000,
    startsAt: today(), endsAt: addDays(today(), 10), createdBy: u._id,
  });
  return { c, id: String(campaign._id) };
}

const cost = (amount: number) => ({ source: 'logistics' as const, sourceRef: 'tour-42', category: 'logistique' as const, label: 'Tournée du 12', amount, spentOn: today() });

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), Campaign.init(), CampaignExpense.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), Campaign.deleteMany({}), CampaignExpense.deleteMany({})]);
});

describe('reported costs', () => {
  it('are recorded once per source id, updated when reported again, and removed by their module', async () => {
    const { c, id } = await brandWithCampaign();
    const first = await recordReportedCost(id, cost(180));
    const again = await recordReportedCost(id, cost(240)); // the same tour, new amount
    expect(again).toBe(first);
    expect(await CampaignExpense.countDocuments({ campaignId: id })).toBe(1);

    const budget = await c.call(budgetRoute, 'GET', `/api/campaigns/${id}/budget`, { params: { id } });
    expect(budget.body.spent).toBe(240);
    expect(budget.body.expenses[0]).toMatchObject({ source: 'logistics', amount: 240 });

    await removeReportedCost(id, 'logistics', 'tour-42');
    expect(await CampaignExpense.countDocuments({ campaignId: id })).toBe(0);
  });

  it("can't be edited or deleted by the brand (409 EXPENSE_REPORTED)", async () => {
    const { c, id } = await brandWithCampaign();
    const expenseId = await recordReportedCost(id, cost(180));
    const path = `/api/campaigns/${id}/expenses/${expenseId}`;
    const patched = await c.call(updateExpenseRoute, 'PATCH', path, { params: { id, expenseId }, body: { amount: 1 } });
    expect(patched.status).toBe(409);
    expect(patched.body.code).toBe('EXPENSE_REPORTED');
    expect((await c.call(deleteExpenseRoute, 'DELETE', path, { params: { id, expenseId } })).status).toBe(409);
    expect(await CampaignExpense.countDocuments({ campaignId: id })).toBe(1);
  });
});

describe('logistics costs, as the module lists them', () => {
  const tour = { id: 'order:a1', category: 'logistique' as const, label: 'Transport, Carrefour La Marsa', amount: 60, spentOn: '2026-11-03' };
  const loss = { id: 'loss:p9', category: 'materiel' as const, label: 'Perte, Kakémono (AB12CD)', amount: 120, spentOn: '2026-11-04' };
  const labels = async (id: string) => (await CampaignExpense.find({ campaignId: id, source: 'logistics' }).sort({ sourceRef: 1 }).lean()).map((e) => `${e.sourceRef} ${e.amount}`);

  it('adds new ids, updates corrected amounts, removes ids no longer listed, and writes nothing when unchanged', async () => {
    const { id } = await brandWithCampaign();
    expect(await syncReportedCosts(id, 'logistics', [tour, loss])).toBe(true);
    expect(await labels(id)).toEqual(['loss:p9 120', 'order:a1 60']);

    expect(await syncReportedCosts(id, 'logistics', [tour, loss])).toBe(false); // same list: no write

    expect(await syncReportedCosts(id, 'logistics', [{ ...tour, amount: 75.5 }])).toBe(true); // corrected, and the piece found again
    expect(await labels(id)).toEqual(['order:a1 75.5']);
  });

  it("never touches the brand's own expenses nor other sources", async () => {
    const { id } = await brandWithCampaign();
    await recordReportedCost(id, { source: 'stand', sourceRef: 'booking-1', category: 'espaces', label: 'Stand A1', amount: 540, spentOn: today() });
    await syncReportedCosts(id, 'logistics', [tour]);
    await syncReportedCosts(id, 'logistics', []);
    expect(await CampaignExpense.countDocuments({ campaignId: id, source: 'stand' })).toBe(1);
    expect(await CampaignExpense.countDocuments({ campaignId: id, source: 'logistics' })).toBe(0);
  });
});
