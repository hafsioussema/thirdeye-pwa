import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { DELETE as deleteExpenseRoute, PATCH as updateExpenseRoute } from '@/app/api/campaigns/[id]/expenses/[expenseId]/route';
import { GET as budgetRoute } from '@/app/api/campaigns/[id]/budget/route';
import { Role } from '@/lib/auth/roles';
import { recordReportedCost, removeReportedCost } from '@/lib/campaigns/reported-costs';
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
