import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as summaryRoute } from '@/app/api/teams/assignments/[id]/summary/route';
import { GET as pdfRoute } from '@/app/api/teams/assignments/[id]/summary/pdf/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { Evaluation } from '@/models/Evaluation';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { StoreInspection } from '@/models/StoreInspection';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamDayReport } from '@/models/TeamDayReport';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { TeamPhoto } from '@/models/TeamPhoto';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (n: number) => dayString(addDays(toDay(storeToday()), n));
const at = (d: string, time: string) => new Date(`${d}T${time}:00+01:00`);
const marsa = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 }, place: 'Aisle 7' };

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const summary = (c: Client, id: string) => c.call(summaryRoute, 'GET', `/api/teams/assignments/${id}/summary`, { params: { id } });
const pdf = (c: Client, id: string) => c.call(pdfRoute, 'GET', `/api/teams/assignments/${id}/summary/pdf`, { params: { id } });

/**
 * A finished 3-day mission (5 to 3 days ago, goal 10 sales a day): day 1 on time with a report of 12 sales, day 2 late
 * (09:40) without a departure but set to 7 h by the PM, report of 6 sales and low stock, day 3 absent. One store check
 * with an issue, a photo, an evaluation of 4.
 */
async function finishedMission() {
  const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp1@test.dev' });
  await User.updateOne({ _id: sp._id }, { $set: { name: 'Sarah Ben Ali' } });
  const a = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: sp._id, createdBy: pmUser._id, startsAt: toDay(day(-5)), endsAt: toDay(day(-3)), ...marsa, shift: { from: '09:00', to: '17:00' }, goals: { sales: 10 } });
  const base = { assignmentId: a._id, projectManagerId: pmUser._id, promoterId: sp._id };
  await TeamCheckIn.create([
    { ...base, day: toDay(day(-5)), at: at(day(-5), '09:00'), leftAt: at(day(-5), '17:00'), onSite: true },
    { ...base, day: toDay(day(-4)), at: at(day(-4), '09:40'), onSite: true },
  ]);
  await TeamHoursFix.create({ ...base, day: toDay(day(-4)), workedMin: 420, note: 'Forgot to check out' });
  await TeamDayReport.create([
    { ...base, day: toDay(day(-5)), contacts: 40, samples: 25, sales: 12, stock: 'ok', goals: { sales: 10 } },
    { ...base, day: toDay(day(-4)), contacts: 30, samples: 20, sales: 6, stock: 'low', goals: { sales: 10 } },
  ]);
  await TeamPhoto.create({ ...base, day: toDay(day(-5)), data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), size: 4 });
  await StoreInspection.create({ projectManagerId: pmUser._id, ...marsa, day: toDay(day(-4)), visitedAt: new Date(), createdBy: pmUser._id, stands: [{ place: 'Aisle 7', checks: { stand: 'ok', stock: 'issue', signage: 'ok', promoter: 'ok' }, note: 'Restock the shelf', promoterIds: [sp._id] }] });
  await Evaluation.create({ ...base, rating: 4, attended: true, onTime: false, incidents: 0, hours: 15, comment: 'Good selling, one late day' });
  return { pm: await loginAs(pmUser.email), sp: await loginAs(sp.email), id: String(a._id) };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, TeamAssignment, TeamCheckIn, TeamHoursFix, TeamDayReport, TeamPhoto, StoreInspection, Evaluation].map((m) => (m as typeof User).deleteMany({})));
});

describe('mission summary', () => {
  it('sums up attendance, hours, results against goals, checks and the evaluation', async () => {
    const { pm, id } = await finishedMission();
    const r = await summary(pm, id);
    expect(r.status).toBe(200);
    const s = r.body;
    expect(s).toMatchObject({
      status: 'finished',
      over: true,
      promoter: { name: 'Sarah Ben Ali' },
      plannedDays: 3,
      attendance: { present: 1, late: 1, absent: 1, punctuality: 50, rate: 67 },
      workedMin: 900,
      totals: { reports: 2, sales: 18, contacts: 70, samples: 45, stockAlerts: 1 },
      goalDays: { withGoal: 2, reached: 1 },
      salesVsGoal: 90,
      photoCount: 1,
      checks: { visits: 1, issues: 1, notes: [{ day: day(-4), note: 'Restock the shelf' }] },
      evaluation: { rating: 4, attended: true, comment: 'Good selling, one late day' },
    });
    expect(s.days.map((d: { presence: string; paidMin: number }) => [d.presence, d.paidMin])).toEqual([['present', 480], ['late', 420], ['absent', 0]]);
  });

  it('gives the same as a PDF file', async () => {
    const { pm, id } = await finishedMission();
    const r = await pm.call(pdfRoute, 'GET', `/api/teams/assignments/${id}/summary/pdf`, { params: { id } });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('content-disposition')).toContain(`mission-sarah-ben-ali-${day(-5)}.pdf`);
  });

  it('only for the manager of that mission', async () => {
    const { sp, id } = await finishedMission();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other@sum.dev' })).email);
    expect((await summary(other, id)).status).toBe(404);
    expect((await pdf(other, id)).status).toBe(404);
    expect((await summary(sp, id)).status).toBe(403);
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER]) {
      const c = await loginAs((await makeUser(role, { hired: true, email: `${role}@sum.dev` })).email);
      expect((await summary(c, id)).status).toBe(403);
      expect((await pdf(c, id)).status).toBe(403);
    }
    const applicant = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'applicant@sum.dev' })).email);
    expect((await summary(applicant, id)).body.code).toBe('NOT_HIRED');
    expect((await summary(other, 'nope')).status).toBe(400);
  });
});
