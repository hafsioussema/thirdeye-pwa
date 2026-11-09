import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { POST as replaceRoute } from '@/app/api/teams/assignments/[id]/replace/route';
import { GET as planningsRoute } from '@/app/api/teams/plannings/route';
import type { Principal } from '@/lib/auth/principal';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { promoterCostsForCampaign, salesForCampaign } from '@/lib/teams/campaign-figures';
import { promoterCount } from '@/lib/teams/public';
import { Campaign } from '@/models/Campaign';
import { CampaignSpace } from '@/models/CampaignSpace';
import { JobOffer } from '@/models/JobOffer';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamDayReport } from '@/models/TeamDayReport';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (n: number) => dayString(addDays(toDay(storeToday()), n));
const at = (d: string, time: string) => new Date(`${d}T${time}:00+01:00`);

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const assign = (c: Client, body: Record<string, unknown>) => c.call(assignRoute, 'POST', '/api/teams/assignments', { body });

/**
 * A brand's campaign with a stand booked and accepted in Carrefour Lac 2 (days 1 to 5), and a PM's job offer for
 * promoters on that campaign, paid 5 TND an hour.
 */
async function setup() {
  const company = await makeUser(Role.COMPANY, { hired: true, email: 'brand@link.dev' });
  const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const [sarah, amel] = await Promise.all(['sarah', 'amel'].map((n) => makeUser(Role.SALES_PROMOTER, { hired: true, email: `${n}@link.dev` })));
  const campaign = await Campaign.create({ companyId: company._id, name: 'Tasting week', client: 'Délice', type: 'degustation', budget: 5000, startsAt: toDay(day(0)), endsAt: toDay(day(10)), createdBy: company._id });
  const space = await CampaignSpace.create({
    campaignId: campaign._id, companyId: company._id, bookingId: 'b1', status: 'accepted', from: toDay(day(1)), to: toDay(day(5)),
    stand: { id: 's1', name: 'Entrance stand', storeName: 'Carrefour Lac 2', city: 'Tunis', hypermarketId: String(new Types.ObjectId()) },
  });
  const offer = await JobOffer.create({
    ownerId: pmUser._id, targetRole: Role.SALES_PROMOTER, title: 'Tasting promoters', description: 'Tasting on the stand', headcount: 2, city: 'Tunis',
    startDate: toDay(day(0)), endDate: toDay(day(10)), schedule: { days: ['MON', 'TUE', 'WED', 'THU', 'FRI'], from: '09:00', to: '17:00' }, payCents: 5000, payUnit: 'HOUR', campaignId: campaign._id, status: 'OPEN',
  });
  return {
    company: { id: String(company._id), role: Role.COMPANY } as unknown as Principal,
    pm: await loginAs(pmUser.email), pmUser, sarahId: String(sarah._id), amelId: String(amel._id),
    campaignId: String(campaign._id), spaceId: String(space._id), offerId: String(offer._id),
  };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, Campaign, CampaignSpace, JobOffer, TeamAssignment, TeamCheckIn, TeamHoursFix, TeamDayReport].map((m) => (m as typeof User).deleteMany({})));
});

describe('missions tied to a campaign', () => {
  it("takes the offer's campaign and the booked stand's store, inside the booked days only", async () => {
    const { pm, sarahId, amelId, campaignId, spaceId, offerId } = await setup();
    // The planning lists the campaign's booked stand.
    const plannings = (await pm.call(planningsRoute, 'GET', '/api/teams/plannings')).body;
    expect(plannings[0]).toMatchObject({ id: offerId, campaign: 'Tasting week', campaignId, stands: [{ id: spaceId, name: 'Entrance stand', storeName: 'Carrefour Lac 2', from: day(1), to: day(5) }] });

    const ok = await assign(pm, { promoterId: sarahId, startsAt: day(1), endsAt: day(3), offerId, campaignSpaceId: spaceId });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ storeName: 'Carrefour Lac 2', place: 'Entrance stand', campaign: { id: campaignId, name: 'Tasting week' }, bookedStand: true });
    const row = await TeamAssignment.findById(ok.body.id).lean();
    expect([String(row!.offerId), String(row!.campaignId), String(row!.campaignSpaceId)]).toEqual([offerId, campaignId, spaceId]);

    // Outside the booking, another store, no offer, someone else's offer or stand: refused.
    expect((await assign(pm, { promoterId: amelId, startsAt: day(4), endsAt: day(6), offerId, campaignSpaceId: spaceId })).status).toBe(400);
    expect((await assign(pm, { promoterId: amelId, startsAt: day(4), endsAt: day(5), offerId, campaignSpaceId: spaceId, storeName: 'Monoprix' })).status).toBe(400);
    expect((await assign(pm, { promoterId: amelId, startsAt: day(4), endsAt: day(5), campaignSpaceId: spaceId })).status).toBe(400);
    expect((await assign(pm, { promoterId: amelId, startsAt: day(4), endsAt: day(5), offerId: String(new Types.ObjectId()) })).status).toBe(404);
    expect((await assign(pm, { promoterId: amelId, startsAt: day(4), endsAt: day(5), offerId, campaignSpaceId: String(new Types.ObjectId()) })).status).toBe(404);
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other@link.dev' })).email);
    expect((await assign(other, { promoterId: amelId, startsAt: day(4), endsAt: day(5), offerId })).status).toBe(404);

    // An offer alone ties the mission to its campaign, at the store the PM chose.
    const plain = await assign(pm, { promoterId: amelId, startsAt: day(6), endsAt: day(6), offerId, storeName: 'Monoprix' });
    expect(plain.body).toMatchObject({ storeName: 'Monoprix', campaign: { name: 'Tasting week' } });
    expect(plain.body.bookedStand).toBeUndefined();

    // The replacement keeps the campaign and the booked stand.
    const replaced = await pm.call(replaceRoute, 'POST', `/api/teams/assignments/${ok.body.id}/replace`, { params: { id: ok.body.id }, body: { promoterId: amelId, from: day(2) } });
    expect(replaced.status).toBe(200);
    expect(replaced.body.replacement).toMatchObject({ campaign: { id: campaignId }, bookedStand: true });
  });
});

describe('what the team module gives the campaign module', () => {
  it('the cost of each promoter so far, from the hours that count and the offer pay', async () => {
    const { company, pmUser, sarahId, campaignId, offerId } = await setup();
    // Two past days: 8 h checked, then a day without a departure the PM set to 7 h 30. Day 3 not worked.
    const a = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: sarahId, createdBy: pmUser._id, startsAt: toDay(day(-3)), endsAt: toDay(day(-1)), storeName: 'Carrefour Lac 2', offerId, campaignId });
    const base = { assignmentId: a._id, projectManagerId: pmUser._id, promoterId: sarahId, onSite: true };
    await TeamCheckIn.create([
      { ...base, day: toDay(day(-3)), at: at(day(-3), '09:00'), leftAt: at(day(-3), '17:00') },
      { ...base, day: toDay(day(-2)), at: at(day(-2), '09:00') },
    ]);
    await TeamHoursFix.create({ ...base, day: toDay(day(-2)), workedMin: 450, note: 'Left at 16:30' });
    await TeamDayReport.create([
      { ...base, day: toDay(day(-3)), contacts: 40, samples: 25, sales: 12, stock: 'ok' },
      { ...base, day: toDay(day(-2)), contacts: 30, samples: 20, sales: 6, stock: 'low' },
    ]);

    // (480 + 450) minutes at 5 TND an hour.
    expect(await promoterCostsForCampaign(company, campaignId)).toEqual([{ promoterId: sarahId, days: 2, amount: 77.5 }]);
    expect(await salesForCampaign(company, campaignId)).toEqual({ units: 18, contacts: 70, samples: 45, reports: 2, reportedUntil: day(-2) });

    // Paid by the day instead: 2 days at 5 TND.
    await JobOffer.updateOne({ _id: offerId }, { $set: { payUnit: 'DAY' } });
    expect((await promoterCostsForCampaign(company, campaignId))[0].amount).toBe(10);

    // Another brand gets nothing. The pool size is Emna's promoterCount (public.ts), unchanged.
    const stranger = { id: String(new Types.ObjectId()), role: Role.COMPANY } as unknown as Principal;
    expect(await promoterCostsForCampaign(stranger, campaignId)).toEqual([]);
    expect(await salesForCampaign(stranger, campaignId)).toBeNull();
    expect(await promoterCount()).toBe(2);
  });
});
