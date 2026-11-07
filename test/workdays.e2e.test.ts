import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as absenceRoute } from '@/app/api/teams/absences/route';
import { PATCH as editRoute } from '@/app/api/teams/assignments/[id]/route';
import { POST as replaceRoute } from '@/app/api/teams/assignments/[id]/replace/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { POST as checkInRoute } from '@/app/api/teams/check-ins/route';
import { GET as hoursRoute } from '@/app/api/teams/hours/route';
import { GET as attendanceRoute } from '@/app/api/teams/me/attendance/route';
import { GET as missionsRoute } from '@/app/api/teams/missions/route';
import { POST as askRoute } from '@/app/api/teams/swaps/route';
import type { Principal } from '@/lib/auth/principal';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { storeToday, WEEK_DAYS, weekDayOf } from '@/lib/teams/attendance';
import { staffingForCampaign } from '@/lib/teams/campaign-figures';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { staffFromOffer } from '@/lib/teams/staffing';
import { weekStartOf } from '@/lib/teams/week';
import { Campaign } from '@/models/Campaign';
import { JobOffer } from '@/models/JobOffer';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamSwap } from '@/models/TeamSwap';
import { TeamTimesheet } from '@/models/TeamTimesheet';
import { TeamUnavailability } from '@/models/TeamUnavailability';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (n: number) => dayString(addDays(toDay(storeToday()), n));
const MF = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
/** The first Monday after today, n days on from it. */
const mondayOffset = (() => {
  for (let n = 1; n <= 7; n++) if (weekDayOf(day(n)) === 'monday') return n;
  return 1;
})();
const mon = (n: number) => day(mondayOffset + n);
/** Every week day but today's: today is a day off of such a mission. */
const notToday = WEEK_DAYS.filter((d) => d !== weekDayOf(day(0)));

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const assign = (c: Client, body: Record<string, unknown>) => c.call(assignRoute, 'POST', '/api/teams/assignments', { body });
const edit = (c: Client, id: string, body: Record<string, unknown>) => c.call(editRoute, 'PATCH', `/api/teams/assignments/${id}`, { params: { id }, body });

async function team() {
  const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const [sarah, amel] = await Promise.all(['sarah', 'amel'].map((n) => makeUser(Role.SALES_PROMOTER, { hired: true, email: `${n}@days.dev` })));
  return { pmUser, pm: await loginAs(pmUser.email), sarah: await loginAs(sarah.email), amel: await loginAs(amel.email), sarahId: String(sarah._id), amelId: String(amel._id) };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init(), TeamCheckIn.init(), TeamAbsence.init(), TeamSwap.init(), TeamTimesheet.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, Campaign, JobOffer, TeamAssignment, TeamCheckIn, TeamAbsence, TeamSwap, TeamTimesheet, TeamUnavailability].map((m) => (m as typeof User).deleteMany({})));
});

describe('missions with work days', () => {
  it('Monday to Friday: no weekend, and the first and last days are work days', async () => {
    const { pm, sarahId } = await team();
    const r = await assign(pm, { promoterId: sarahId, startsAt: mon(0), endsAt: mon(11), storeName: 'Monoprix', workDays: MF });
    expect(r.status).toBe(201);
    expect(r.body.workDays).toEqual(MF);
    expect((await assign(pm, { promoterId: sarahId, startsAt: mon(12), endsAt: mon(14), workDays: MF })).status).toBe(400); // starts on a Saturday
    expect((await assign(pm, { promoterId: sarahId, startsAt: mon(14), endsAt: mon(14), workDays: ['monday', 'monday'] })).status).toBe(400);
    // Every day is the same as none.
    const all = await assign(pm, { promoterId: sarahId, startsAt: mon(14), endsAt: mon(15), workDays: [...WEEK_DAYS] });
    expect(all.status).toBe(201);
    expect(all.body.workDays).toBeUndefined();
  });

  it('a day off: no check-in, no absence to report, not on Today, not in the hours', async () => {
    const { pmUser, pm, sarah, sarahId } = await team();
    const a = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: sarahId, createdBy: pmUser._id, startsAt: toDay(day(-1)), endsAt: toDay(day(1)), storeName: 'Monoprix', workDays: notToday });
    expect((await sarah.call(checkInRoute, 'POST', '/api/teams/check-ins', { body: { assignmentId: String(a._id) } })).body.code).toBe('NOT_TODAY');
    expect((await sarah.call(absenceRoute, 'POST', '/api/teams/absences', { body: { assignmentId: String(a._id), day: day(0), reason: 'sick' } })).status).toBe(400);
    expect((await sarah.call(missionsRoute, 'GET', '/api/teams/missions')).body.today).toEqual([]);
    expect((await pm.call(attendanceRoute, 'GET', '/api/teams/me/attendance')).body.rows).toEqual([]);
    const hours = (await pm.call(hoursRoute, 'GET', `/api/teams/hours?start=${day(0)}`)).body;
    expect(hours.promoters.flatMap((p: { days: { day: string }[] }) => p.days.map((d) => d.day))).not.toContain(day(0));
    // The promoter's coming days do not offer the day off either.
    expect((await sarah.call(missionsRoute, 'GET', '/api/teams/missions')).body.upcoming[0].workDays).toEqual(notToday);
  });

  it('changed before the mission starts only; a replacement and a swap keep to work days', async () => {
    const { pm, amel, sarahId, amelId } = await team();
    const r = await assign(pm, { promoterId: sarahId, startsAt: mon(0), endsAt: mon(11), storeName: 'Monoprix', workDays: MF });
    const id = r.body.id as string;
    expect((await edit(pm, id, { workDays: ['monday', 'tuesday'] })).status).toBe(400); // Friday the 11th is not a Monday or Tuesday
    expect((await edit(pm, id, { workDays: null })).body.workDays).toBeUndefined(); // every day again
    expect((await edit(pm, id, { workDays: MF })).body.workDays).toEqual(MF);
    // Replaced from the Saturday: Amel starts the Monday after, Sarah keeps up to the Friday.
    const rep = await pm.call(replaceRoute, 'POST', `/api/teams/assignments/${id}/replace`, { params: { id }, body: { promoterId: amelId, from: mon(5) } });
    expect(rep.status).toBe(200);
    expect([rep.body.replaced.endsAt, rep.body.replacement.startsAt, rep.body.replacement.workDays]).toEqual([mon(4), mon(7), MF]);
    // A swap is for a work day.
    expect((await amel.call(askRoute, 'POST', '/api/teams/swaps', { body: { assignmentId: rep.body.replacement.id, day: mon(12), toId: sarahId } })).status).toBe(400);
    // Once started, the days worked stay.
    await TeamAssignment.updateOne({ _id: rep.body.replacement.id }, { $set: { startsAt: toDay(day(-2)) } });
    expect((await edit(pm, rep.body.replacement.id, { workDays: [...WEEK_DAYS] })).status).toBe(400);
  });
});

describe('staffing a promoter from a job offer (recruitment)', () => {
  async function offerSetup() {
    const t = await team();
    const company = await makeUser(Role.COMPANY, { hired: true, email: 'brand@days.dev' });
    const campaign = await Campaign.create({ companyId: company._id, name: 'Week tasting', client: 'Brand', type: 'degustation', budget: 1000, startsAt: toDay(day(0)), endsAt: toDay(day(40)), createdBy: company._id, needs: { promoters: { count: 3 } } });
    const offer = await JobOffer.create({
      ownerId: t.pmUser._id, targetRole: Role.SALES_PROMOTER, title: 'Tasting', description: 'Tasting', headcount: 3, city: 'Tunis',
      startDate: toDay(mon(0)), endDate: toDay(mon(11)), schedule: { days: MF, from: '10:00', to: '18:00' }, payCents: 5000, payUnit: 'HOUR', campaignId: campaign._id, status: 'OPEN',
    });
    const pmPrincipal = { id: String(t.pmUser._id), role: Role.PROJECT_MANAGER, isHired: true } as unknown as Principal;
    return { ...t, offer: offer.toObject(), pmPrincipal, company: { id: String(company._id), role: Role.COMPANY } as unknown as Principal, campaignId: String(campaign._id) };
  }

  it("skips the days they work elsewhere or can't work, follows the offer's days, ties the missions to the campaign", async () => {
    const { pmUser, pmPrincipal, sarahId, offer, company, campaignId } = await offerSetup();
    // Busy on Tuesday of week 1 elsewhere, can't work Thursday of week 1.
    await TeamAssignment.create({ projectManagerId: new Types.ObjectId(), promoterId: sarahId, createdBy: pmUser._id, startsAt: toDay(mon(1)), endsAt: toDay(mon(1)), storeName: 'Elsewhere' });
    await TeamUnavailability.create({ promoterId: sarahId, startsAt: toDay(mon(3)), endsAt: toDay(mon(3)) });
    const r = await staffFromOffer(pmPrincipal, sarahId, offer);
    // Monday, Wednesday, then Friday of week 1 to Friday of week 2 (the weekend between is a day off, not a gap).
    expect(r.periods).toEqual([{ startsAt: mon(0), endsAt: mon(0) }, { startsAt: mon(2), endsAt: mon(2) }, { startsAt: mon(4), endsAt: mon(11) }]);
    expect(r.busy).toEqual([{ startsAt: mon(1), endsAt: mon(1) }, { startsAt: mon(3), endsAt: mon(3) }]);
    const rows = await TeamAssignment.find({ _id: { $in: r.assignmentIds } }).lean();
    expect(rows.every((x) => String(x.campaignId) === campaignId && String(x.offerId) === String(offer._id) && x.workDays?.join() === MF.join() && x.shift?.from === '10:00')).toBe(true);
    expect(await staffingForCampaign(company, campaignId)).toEqual({ needed: 3, staffed: 1 });
  });

  it('all or nothing: when one mission cannot be made, none is left', async () => {
    const { pmUser, pmPrincipal, sarahId, offer } = await offerSetup();
    // The second week's hours are already approved for this manager: its mission is refused.
    await TeamUnavailability.create({ promoterId: sarahId, startsAt: toDay(mon(5)), endsAt: toDay(mon(6)) });
    await TeamTimesheet.create({ projectManagerId: pmUser._id, promoterId: sarahId, week: toDay(weekStartOf(mon(7))), totalMin: 0, days: [], approvedAt: new Date() });
    await expect(staffFromOffer(pmPrincipal, sarahId, offer)).rejects.toMatchObject({ code: 'WEEK_APPROVED' });
    expect(await TeamAssignment.countDocuments({ promoterId: sarahId })).toBe(0);
  });
});
