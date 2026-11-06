import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as notificationsRoute } from '@/app/api/notifications/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { GET as busyRoute } from '@/app/api/teams/busy-promoters/route';
import { POST as checkInRoute } from '@/app/api/teams/check-ins/route';
import { POST as checkOutRoute } from '@/app/api/teams/check-outs/route';
import { POST as absenceRoute } from '@/app/api/teams/absences/route';
import { PATCH as endRoute } from '@/app/api/teams/assignments/[id]/end/route';
import { POST as inspectRoute } from '@/app/api/teams/inspections/route';
import { GET as historyRoute } from '@/app/api/teams/missions/history/route';
import { GET as teamReportsRoute, PUT as saveReportRoute } from '@/app/api/teams/day-reports/route';
import { GET as myReportsRoute } from '@/app/api/teams/day-reports/mine/route';
import { GET as attendanceRoute } from '@/app/api/teams/me/attendance/route';
import { GET as indicatorsRoute } from '@/app/api/teams/me/indicators/route';
import { GET as weekRoute } from '@/app/api/teams/me/week/route';
import { GET as memberRoute } from '@/app/api/teams/members/[id]/route';
import { GET as missionsRoute } from '@/app/api/teams/missions/route';
import { GET as planningsRoute } from '@/app/api/teams/plannings/route';
import { GET as reportRoute } from '@/app/api/teams/reports/attendance/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { hhmm, storeClock } from '@/lib/teams/attendance';
import { addDays, dayString, today } from '@/lib/teams/days';
import { JobOffer } from '@/models/JobOffer';
import { Notification } from '@/models/Notification';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { Store } from '@/models/CatalogStore';
import { StoreInspection } from '@/models/StoreInspection';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamDayReport } from '@/models/TeamDayReport';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (offset: number) => dayString(addDays(today(), offset));
const marsa = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 }, place: 'Aisle 7' };
/** A position about 100 m from the store, and one about 5 km away. */
const near = { lat: 36.8906, lng: 10.3216, accuracy: 20 };
const far = { lat: 36.85, lng: 10.3, accuracy: 20 };

/** A shift that started `ago` minutes before now (store time) and ends in 2 hours (clamped to the day). */
function shiftStarted(ago: number) {
  const { minutes } = storeClock(new Date());
  return { from: hhmm(Math.max(0, minutes - ago)), to: hhmm(Math.min(23 * 60 + 59, minutes + 120)) };
}

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

const assign = (c: Client, body: Record<string, unknown>) => c.call(assignRoute, 'POST', '/api/teams/assignments', { body });
const missions = (c: Client) => c.call(missionsRoute, 'GET', '/api/teams/missions');
const checkIn = (c: Client, body: Record<string, unknown>) => c.call(checkInRoute, 'POST', '/api/teams/check-ins', { body });
const attendance = (c: Client, qs = '') => c.call(attendanceRoute, 'GET', `/api/teams/me/attendance${qs}`);
const week = (c: Client, qs = '') => c.call(weekRoute, 'GET', `/api/teams/me/week${qs}`);
const indicators = (c: Client) => c.call(indicatorsRoute, 'GET', '/api/teams/me/indicators');
const member = (c: Client, id: string) => c.call(memberRoute, 'GET', `/api/teams/members/${id}`, { params: { id } });
const report = (c: Client, qs = '') => c.call(reportRoute, 'GET', `/api/teams/reports/attendance${qs}`);
const busy = (c: Client, qs = '') => c.call(busyRoute, 'GET', `/api/teams/busy-promoters${qs}`);
const plannings = (c: Client) => c.call(planningsRoute, 'GET', '/api/teams/plannings');
const notifications = (c: Client) => c.call(notificationsRoute, 'GET', '/api/notifications');
const checkOut = (c: Client, body: Record<string, unknown>) => c.call(checkOutRoute, 'POST', '/api/teams/check-outs', { body });
const absence = (c: Client, body: Record<string, unknown>) => c.call(absenceRoute, 'POST', '/api/teams/absences', { body });
const history = (c: Client) => c.call(historyRoute, 'GET', '/api/teams/missions/history');
const end = (c: Client, id: string) => c.call(endRoute, 'PATCH', `/api/teams/assignments/${id}/end`, { params: { id } });
const inspect = (c: Client, body: Record<string, unknown>) => c.call(inspectRoute, 'POST', '/api/teams/inspections', { body });
const saveReport = (c: Client, body: Record<string, unknown>) => c.call(saveReportRoute, 'PUT', '/api/teams/day-reports', { body });
const myReports = (c: Client) => c.call(myReportsRoute, 'GET', '/api/teams/day-reports/mine');
const teamReports = (c: Client, qs = '') => c.call(teamReportsRoute, 'GET', `/api/teams/day-reports${qs}`);
const ofType = async (c: Client, type: string) => (await notifications(c)).body.items.filter((n: { type: string }) => n.type === type);

/** A hired PM and two hired promoters, all logged in. */
async function team() {
  const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const sp1 = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp1@test.dev' });
  const sp2 = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp2@test.dev' });
  await User.updateOne({ _id: sp1._id }, { $set: { name: 'Sarah Ben Ali' } });
  return {
    pmId: String(pmUser._id),
    pm: await loginAs(pmUser.email),
    sp1Id: String(sp1._id),
    sp2Id: String(sp2._id),
    sp1: await loginAs(sp1.email),
    sp2: await loginAs(sp2.email),
  };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init(), TeamCheckIn.init(), TeamAbsence.init(), Notification.init(), JobOffer.init(), StoreInspection.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Session.deleteMany({}),
    RateLimit.deleteMany({}),
    TeamAssignment.deleteMany({}),
    TeamCheckIn.deleteMany({}),
    TeamAbsence.deleteMany({}),
    TeamDayReport.deleteMany({}),
    StoreInspection.deleteMany({}),
    Store.deleteMany({}),
    Notification.deleteMany({}),
    JobOffer.deleteMany({}),
  ]);
});

describe('presence: permission matrix', () => {
  const pmRoutes = (c: Client, id: string) => [
    attendance(c),
    week(c),
    indicators(c),
    member(c, id),
    report(c),
    busy(c, `?from=${day(0)}&to=${day(1)}`),
    plannings(c),
  ];

  it('only a hired project manager reads the team routes, only a hired promoter checks in', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.SALES_PROMOTER]) {
      const u = await makeUser(role, { hired: true, email: `${role}@matrix.dev` });
      const c = await loginAs(u.email);
      for (const r of await Promise.all(pmRoutes(c, String(u._id)))) expect(r.status).toBe(403);
    }
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.PROJECT_MANAGER]) {
      const c = await loginAs((await User.findOne({ role }))?.email ?? (await makeUser(role, { hired: true, email: `${role}@sp.dev` })).email);
      expect((await missions(c)).status).toBe(403);
      expect((await history(c)).status).toBe(403);
      expect((await checkIn(c, { assignmentId: '0'.repeat(24) })).status).toBe(403);
      expect((await checkOut(c, { assignmentId: '0'.repeat(24) })).status).toBe(403);
      expect((await absence(c, { assignmentId: '0'.repeat(24), day: day(0), reason: 'sick' })).status).toBe(403);
    }
  });

  it('refuses an applicant project manager with NOT_HIRED (promoters never wait for hiring)', async () => {
    const pm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'applicant-pm@test.dev' })).email);
    for (const r of await Promise.all(pmRoutes(pm, '0'.repeat(24)))) {
      expect(r.status).toBe(403);
      expect(r.body.code).toBe('NOT_HIRED');
    }
    const sp = await loginAs((await makeUser(Role.SALES_PROMOTER, { email: 'new-sp@test.dev' })).email);
    expect((await missions(sp)).body).toMatchObject({ today: [], upcoming: [] });
    expect((await checkIn(sp, { assignmentId: '0'.repeat(24) })).status).toBe(404);
  });
});

describe('presence: check-in', () => {
  it('a promoter checks in once on their own mission of today; late and on site are worked out by the server', async () => {
    const { pm, sp1, sp2, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(2), ...marsa, shift: shiftStarted(60) });
    expect(a.status).toBe(201);
    expect(a.body.shift).toEqual(shiftStarted(60));

    const mine = await missions(sp1);
    expect(mine.status).toBe(200);
    expect(mine.body.today).toHaveLength(1);
    expect(mine.body.today[0]).toMatchObject({ id: a.body.id, storeName: marsa.storeName, window: 'open', checkIn: null });

    // Someone else's assignment does not exist for them, smuggled or bad fields are refused.
    expect((await checkIn(sp2, { assignmentId: a.body.id })).status).toBe(404);
    expect((await checkIn(sp1, { assignmentId: a.body.id, promoterId: sp1Id })).status).toBe(400);
    expect((await checkIn(sp1, { assignmentId: a.body.id, position: { lat: 200, lng: 0, accuracy: 5 } })).status).toBe(400);
    expect((await checkIn(sp1, { assignmentId: 'nope' })).status).toBe(400);

    const done = await checkIn(sp1, { assignmentId: a.body.id, position: near });
    expect(done.status).toBe(201);
    expect(done.body.presence).toBe(storeClock(new Date()).minutes >= 60 ? 'late' : 'present');
    expect(done.body.checkIn.onSite).toBe(true);
    expect(done.body.checkIn.distanceM).toBeLessThan(300);
    // Only the distance is stored, never the position.
    const saved = await TeamCheckIn.findOne({}).lean();
    expect(saved).not.toHaveProperty('lat');
    expect(JSON.stringify(saved)).not.toContain(String(near.lat));

    const again = await checkIn(sp1, { assignmentId: a.body.id, position: near });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_CHECKED_IN');
    expect((await missions(sp1)).body.today[0].checkIn).not.toBeNull();
  });

  it('marks a check-in far from the stand, accepts one without a position, refuses a mission that is not today', async () => {
    const { pm, sp1, sp2, sp1Id, sp2Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(0), ...marsa, shift: shiftStarted(5) });
    const b = await assign(pm, { promoterId: sp2Id, startsAt: day(0), endsAt: day(0), ...marsa, shift: shiftStarted(5) });
    const farAway = await checkIn(sp1, { assignmentId: a.body.id, position: far });
    expect(farAway.status).toBe(201);
    expect(farAway.body.presence).toBe('present');
    expect(farAway.body.checkIn.onSite).toBe(false);
    // Accepted, but the project manager is told at once, with the distance (never the position).
    const told = await ofType(pm, 'CHECK_IN_OFF_SITE');
    expect(told).toHaveLength(1);
    expect(told[0].title).toMatch(/^Sarah Ben Ali checked in \d+(\.\d)? km from the stand$/);
    expect((await report(pm)).body.promoters.find((p: { offSite: number }) => p.offSite === 1)).toBeTruthy();
    const blind = await checkIn(sp2, { assignmentId: b.body.id });
    expect(blind.status).toBe(201);
    expect(blind.body.checkIn).toMatchObject({ onSite: null, distanceM: null });

    const later = await assign(pm, { promoterId: sp1Id, startsAt: day(1), endsAt: day(2), ...marsa });
    const early = await checkIn(sp1, { assignmentId: later.body.id });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('NOT_TODAY');
  });

  it('refuses a bad shift when assigning', async () => {
    const { pm, sp1Id } = await team();
    expect((await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), shift: { from: '17:00', to: '09:00' } })).status).toBe(400);
    expect((await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), shift: { from: '9h', to: '17:00' } })).status).toBe(400);
    expect((await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), shift: { from: '09:00', to: '17:00', late: 1 } })).status).toBe(400);
  });
});

describe('presence: what the project manager sees', () => {
  async function day0() {
    const t = await team();
    const a = await assign(t.pm, { promoterId: t.sp1Id, startsAt: day(0), endsAt: day(3), ...marsa, shift: shiftStarted(5) });
    const b = await assign(t.pm, { promoterId: t.sp2Id, startsAt: day(0), endsAt: day(3), ...marsa, place: 'Entrance', shift: shiftStarted(40) });
    expect((await checkIn(t.sp1, { assignmentId: a.body.id, position: near })).status).toBe(201);
    return { ...t, a: a.body.id as string, b: b.body.id as string };
  }

  it("lists today's team with who checked in and who has not, and alerts once", async () => {
    const { pm, a, b } = await day0();
    const r = await attendance(pm);
    expect(r.status).toBe(200);
    expect(r.body.rows.map((x: { member: { id: string }; presence: string }) => [x.member.id, x.presence])).toEqual([[b, 'missing'], [a, 'present']]);
    expect(r.body.counts).toMatchObject({ present: 1, missing: 1 });
    expect(r.body.rows[1].checkIn.onSite).toBe(true);
    expect((await attendance(pm, '?day=2026-02-30')).status).toBe(400);
    expect((await attendance(pm, '?day=today&x=1')).status).toBe(400);

    const alerts = async () => (await notifications(pm)).body.items.filter((n: { type: string }) => n.type === 'CHECK_IN_MISSING');
    expect(await alerts()).toHaveLength(1);
    expect((await alerts())[0]).toMatchObject({ title: 'SALES_PROMOTER has not checked in', link: '/app/missions' });

    const dash = await indicators(pm);
    expect(dash.status).toBe(200);
    expect(dash.body.today).toMatchObject({ present: 1, missing: 1 });
    expect(dash.body.alerts.map((x: { member: { id: string } }) => x.member.id)).toEqual([b]);
    expect(dash.body.team).toMatchObject({ people: 2, onDuty: 2 });
  });

  it('never shows another manager anything of this team', async () => {
    const { a, sp1Id } = await day0();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other-pm@test.dev' })).email);
    expect((await attendance(other)).body.rows).toEqual([]);
    expect((await member(other, sp1Id)).status).toBe(404);
    expect((await week(other)).body.days.every((d: { members: unknown[] }) => !d.members.length)).toBe(true);
    expect((await report(other)).body.promoters).toEqual([]);
    expect((await indicators(other)).body.alerts).toEqual([]);
    expect((await notifications(other)).body.items).toEqual([]);
    expect(a).toBeTruthy();
  });

  it("gives a member's page with history and attendance", async () => {
    const { pm, sp1Id, a } = await day0();
    const r = await member(pm, sp1Id);
    expect(r.status).toBe(200);
    expect(r.body.promoter).toMatchObject({ id: sp1Id, name: 'Sarah Ben Ali', isActive: true });
    expect(r.body.attendance).toMatchObject({ present: 1, late: 0, absent: 0, rate: 100 });
    expect(r.body.assignments.map((x: { id: string }) => x.id)).toEqual([a]);
    expect(r.body.recent[0]).toMatchObject({ assignmentId: a, presence: 'present' });
    expect((await member(pm, 'bad')).status).toBe(400);
    expect((await member(pm, '0'.repeat(24))).status).toBe(404);
  });

  it('plans the week and reports attendance per promoter and store', async () => {
    const { pm } = await day0();
    const w = await week(pm, `?start=${day(0)}`);
    expect(w.status).toBe(200);
    expect(w.body.days).toHaveLength(7);
    expect(new Date(`${w.body.start}T00:00:00Z`).getUTCDay()).toBe(1); // Monday
    expect(w.body.days.find((d: { day: string }) => d.day === day(0)).members).toHaveLength(2);

    const r = await report(pm);
    expect(r.status).toBe(200);
    expect(r.body.totals).toMatchObject({ present: 1, missing: 1 });
    expect(r.body.promoters.map((p: { name: string; present: number }) => [p.name, p.present])).toEqual(expect.arrayContaining([['Sarah Ben Ali', 1]]));
    expect(r.body.stores[0]).toMatchObject({ name: marsa.storeName, covered: 1 });
    expect((await report(pm, `?from=${day(-100)}&to=${day(0)}`)).status).toBe(400);
    expect((await report(pm, `?from=${day(0)}`)).status).toBe(400);
  });
});

describe('add promoter helpers', () => {
  it('names promoters busy on the period with their dates only', async () => {
    const { pm, sp1Id } = await team();
    await assign(pm, { promoterId: sp1Id, startsAt: day(2), endsAt: day(4), ...marsa });
    const r = await busy(pm, `?from=${day(3)}&to=${day(6)}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: sp1Id, name: 'Sarah Ben Ali', skills: [], busy: [{ startsAt: day(2), endsAt: day(4) }] }]);
    expect((await busy(pm, `?from=${day(5)}&to=${day(6)}`)).body).toEqual([]);
    expect((await busy(pm)).status).toBe(400);
    expect((await busy(pm, `?from=${day(3)}&to=${day(1)}`)).status).toBe(400);
  });

  it("offers the caller's own campaign plannings, with their hours", async () => {
    const { pm, pmId } = await team();
    const offer = {
      targetRole: Role.SALES_PROMOTER,
      title: 'Tasting week',
      description: 'Tasting',
      headcount: 2,
      city: 'Tunis',
      startDate: addDays(today(), 1),
      endDate: addDays(today(), 5),
      schedule: { days: ['MON'], from: '10:00', to: '18:00' },
      payCents: 1000,
      payUnit: 'DAY' as const,
      status: 'OPEN' as 'OPEN' | 'CLOSED',
    };
    await JobOffer.create({ ...offer, ownerId: pmId });
    await JobOffer.create({ ...offer, ownerId: pmId, title: 'Closed one', status: 'CLOSED' as const });
    const other = await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other-pm@test.dev' });
    await JobOffer.create({ ...offer, ownerId: other._id, title: 'Not mine' });
    const r = await plannings(pm);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: expect.any(String), title: 'Tasting week', campaign: null, startsAt: day(1), endsAt: day(5), shift: { from: '10:00', to: '18:00' } }]);
  });
});

describe('the mission between the project manager and the promoter', () => {
  it('tells the promoter when their manager adds or cancels a mission', async () => {
    const { pm, sp1, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(2), endsAt: day(4), ...marsa, shift: { from: '10:00', to: '18:00' } });
    const added = await ofType(sp1, 'MISSION_UPDATE');
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ title: 'Nouvelle mission', link: '/app/missions' });
    expect(added[0].message).toContain('Monoprix Express La Marsa');
    expect(added[0].message).toContain('10:00');
    expect((await end(pm, a.body.id)).status).toBe(200);
    expect((await ofType(sp1, 'MISSION_UPDATE')).map((n: { title: string }) => n.title)).toEqual(['Mission annulée', 'Nouvelle mission']);
  });

  it('checks out after checking in, once, and both sides see the time worked', async () => {
    const { pm, sp1, sp2, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), ...marsa, shift: shiftStarted(5) });
    const before = await checkOut(sp1, { assignmentId: a.body.id });
    expect(before.status).toBe(409);
    expect(before.body.code).toBe('NOT_CHECKED_IN');
    await checkIn(sp1, { assignmentId: a.body.id, position: near });
    expect((await checkOut(sp2, { assignmentId: a.body.id })).status).toBe(404);
    const out = await checkOut(sp1, { assignmentId: a.body.id });
    expect(out.status).toBe(200);
    expect(out.body.checkIn.leftAt).toEqual(expect.any(String));
    expect(out.body.checkIn.workedMin).toBe(0);
    expect((await checkOut(sp1, { assignmentId: a.body.id })).body.code).toBe('ALREADY_CHECKED_OUT');
    expect((await attendance(pm)).body.rows[0].checkIn.leftAt).toEqual(out.body.checkIn.leftAt);
    expect((await missions(sp1)).body.today[0].checkIn.leftAt).toEqual(out.body.checkIn.leftAt);
  });

  it('a reported absence reaches the manager at once, replaces the missing alert, and a check-in cancels it', async () => {
    const { pm, sp1, sp2, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(3), ...marsa, shift: shiftStarted(40) });

    expect((await absence(sp2, { assignmentId: a.body.id, day: day(0), reason: 'sick' })).status).toBe(404);
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(-1), reason: 'sick' })).status).toBe(400);
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(5), reason: 'sick' })).status).toBe(400);
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(0), reason: 'bored' })).status).toBe(400);
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(0), reason: 'sick', promoterId: sp1Id })).status).toBe(400);

    const r = await absence(sp1, { assignmentId: a.body.id, day: day(0), reason: 'transport', note: 'Bus strike' });
    expect(r.status).toBe(201);
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(0), reason: 'sick' })).body.code).toBe('ALREADY_REPORTED');
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(2), reason: 'family' })).status).toBe(201);

    const told = await ofType(pm, 'ABSENCE_REPORTED');
    expect(told).toHaveLength(2);
    expect(told.map((n: { message: string }) => n.message).join()).toContain('Bus strike');
    expect(await ofType(pm, 'CHECK_IN_MISSING')).toEqual([]); // reported, so no "has not checked in" alert

    const today = await attendance(pm);
    expect(today.body.rows[0]).toMatchObject({ presence: 'reported', absence: { reason: 'transport', note: 'Bus strike' } });
    const dash = await indicators(pm);
    expect(dash.body.alerts[0].presence).toBe('reported');
    expect(dash.body.upcomingAbsences).toMatchObject([{ day: day(2), reason: 'family' }]);
    expect((await missions(sp1)).body.today[0]).toMatchObject({ presence: 'reported', absence: { reason: 'transport' } });

    // Came after all.
    expect((await checkIn(sp1, { assignmentId: a.body.id, position: near })).status).toBe(201);
    expect((await attendance(pm)).body.rows[0].presence).toMatch(/present|late/);
    expect((await absence(sp1, { assignmentId: a.body.id, day: day(0), reason: 'sick' })).body.code).toBe('ALREADY_CHECKED_IN');
  });

  it("sends the store check's issues to the promoters of that stand", async () => {
    const { pm, sp1, sp2, sp1Id, sp2Id } = await team();
    await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), ...marsa });
    await assign(pm, { promoterId: sp2Id, startsAt: day(0), endsAt: day(1), ...marsa, place: 'Entrance' });
    const saved = await inspect(pm, {
      storeName: marsa.storeName,
      location: marsa.location,
      stands: [
        { place: 'Aisle 7', checks: { stand: 'ok', stock: 'issue', signage: 'issue', promoter: 'ok' }, note: 'Refill the shelf' },
        { place: 'Entrance', checks: { stand: 'ok', stock: 'ok', signage: 'ok', promoter: 'ok' } },
      ],
    });
    expect(saved.status).toBe(200);
    const feedback = await ofType(sp1, 'INSPECTION_FEEDBACK');
    expect(feedback).toHaveLength(1);
    expect(feedback[0].title).toBe('Contrôle de votre stand : 2 points à corriger');
    expect(feedback[0].message).toContain('Refill the shelf');
    expect(await ofType(sp2, 'INSPECTION_FEEDBACK')).toEqual([]);
  });

  it("gives the promoter their own record, the same numbers their manager sees", async () => {
    const { pm, sp1, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(0), ...marsa, shift: shiftStarted(5) });
    await checkIn(sp1, { assignmentId: a.body.id, position: near });
    const h = await history(sp1);
    expect(h.status).toBe(200);
    expect(h.body.counts).toMatchObject({ present: 1, rate: 100, punctuality: 100 });
    expect(h.body.days[0]).toMatchObject({ day: day(0), storeName: marsa.storeName, presence: 'present' });
    expect((await member(pm, sp1Id)).body.attendance).toMatchObject({ present: 1, rate: 100 });
  });
});

describe('offline check-ins and the stand plan', () => {
  it('takes a check-in made offline at the phone time, marked as sent later, within limits', async () => {
    const { pm, sp1, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(0), ...marsa, shift: shiftStarted(90) });
    expect((await checkIn(sp1, { assignmentId: a.body.id, at: new Date(Date.now() + 10 * 60_000).toISOString() })).status).toBe(400);
    expect((await checkIn(sp1, { assignmentId: a.body.id, at: new Date(Date.now() - 19 * 3_600_000).toISOString() })).status).toBe(400);
    expect((await checkIn(sp1, { assignmentId: a.body.id, at: 'yesterday' })).status).toBe(400);

    // Taken 85 minutes ago (5 minutes after the start) without a network, sent now: on time, and said so.
    const takenAt = new Date(Date.now() - 85 * 60_000);
    const r = await checkIn(sp1, { assignmentId: a.body.id, at: takenAt.toISOString(), position: near });
    expect(r.status).toBe(201);
    expect(r.body.presence).toBe('present');
    expect(r.body.checkIn).toMatchObject({ offline: true, onSite: true });
    expect(Math.abs(new Date(r.body.checkIn.at).getTime() - takenAt.getTime())).toBeLessThan(1000);
    expect((await attendance(pm)).body.rows[0].checkIn.offline).toBe(true);

    // A check-out never before the arrival; then at the phone time.
    expect((await checkOut(sp1, { assignmentId: a.body.id, at: new Date(takenAt.getTime() - 60_000).toISOString() })).status).toBe(409);
    const out = await checkOut(sp1, { assignmentId: a.body.id, at: new Date(takenAt.getTime() + 60 * 60_000).toISOString() });
    expect(out.status).toBe(200);
    expect(out.body.checkIn.workedMin).toBe(60);
  });

  it("shows the promoter where their stand is, from their manager's plan, and the manager's map shows their check-in", async () => {
    const { pm, sp1, sp2, sp1Id, sp2Id } = await team();
    await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), ...marsa, shift: shiftStarted(5) });
    await assign(pm, { promoterId: sp2Id, startsAt: day(0), endsAt: day(1), ...marsa, place: 'Entrance' });
    const mine = (await missions(sp1)).body.today[0];
    expect(mine.plan.outline.length).toBeGreaterThan(2);
    expect(mine.plan.stands.map((s: { place: string; mine: boolean }) => [s.place, s.mine]).sort()).toEqual([['Aisle 7', true], ['Entrance', false]]);
    expect(JSON.stringify(mine.plan)).not.toContain('SALES_PROMOTER'); // stand names only, no colleague's name
    expect((await missions(sp2)).body.today[0].plan.stands.find((s: { mine: boolean }) => s.mine).place).toBe('Entrance');
  });
});

describe("the promoter's end-of-day report", () => {
  it('is written for a day worked, corrected, read by the manager, and a low stock alerts them', async () => {
    const { pm, sp1, sp2, sp1Id } = await team();
    const a = await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(2), ...marsa, shift: shiftStarted(5) });
    const body = { assignmentId: a.body.id, day: day(0), contacts: 34, samples: 20, sales: 12, stock: 'ok' };

    expect((await saveReport(sp1, body)).body.code).toBe('NOT_CHECKED_IN'); // a report is for a day worked
    await checkIn(sp1, { assignmentId: a.body.id, position: near });
    expect((await saveReport(sp2, body)).status).toBe(404);
    expect((await saveReport(sp1, { ...body, day: day(1) })).status).toBe(400); // not yet
    expect((await saveReport(sp1, { ...body, sales: -1 })).status).toBe(400);
    expect((await saveReport(sp1, { ...body, stock: 'plenty' })).status).toBe(400);
    expect((await saveReport(sp1, { ...body, promoterId: sp1Id })).status).toBe(400);

    expect((await saveReport(sp1, body)).status).toBe(200);
    expect(await ofType(pm, 'STOCK_ALERT')).toEqual([]);
    const fixed = await saveReport(sp1, { ...body, sales: 15, stock: 'low', note: 'Plus que 3 cartons' });
    expect(fixed.body.report).toMatchObject({ sales: 15, stock: 'low', note: 'Plus que 3 cartons' });
    expect(await TeamDayReport.countDocuments()).toBe(1); // corrected, not added

    const alert = await ofType(pm, 'STOCK_ALERT');
    expect(alert).toHaveLength(1);
    expect(alert[0].title).toBe('Stock running low at Monoprix Express La Marsa, Aisle 7');

    const mine = await myReports(sp1);
    expect(mine.body.totals).toMatchObject({ reports: 1, contacts: 34, sales: 15, stockAlerts: 1 });
    expect(mine.body.days[0]).toMatchObject({ day: day(0), editable: true, report: { sales: 15 } });

    const team1 = await teamReports(pm);
    expect(team1.status).toBe(200);
    expect(team1.body.totals).toMatchObject({ reports: 1, sales: 15, stockAlerts: 1 });
    expect(team1.body.reports[0]).toMatchObject({ promoter: { name: 'Sarah Ben Ali' }, storeName: marsa.storeName, stock: 'low' });
    expect(team1.body.byDay.find((d: { day: string }) => d.day === day(0)).sales).toBe(15);
    expect((await attendance(pm)).body.rows[0].report).toMatchObject({ contacts: 34, sales: 15, stock: 'low' });

    // Another manager sees none of it; other roles are refused.
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other-pm@test.dev' })).email);
    expect((await teamReports(other)).body.reports).toEqual([]);
    expect((await teamReports(sp1)).status).toBe(403);
    expect((await saveReport(pm, body)).status).toBe(403);
    expect((await myReports(pm)).status).toBe(403);
  });
});

describe('store check, person by person', () => {
  it('checks "there and in uniform" for each promoter of a stand and tells only whom it concerns', async () => {
    const { pm, sp1, sp2, sp1Id, sp2Id, pmId } = await team();
    await assign(pm, { promoterId: sp1Id, startsAt: day(0), endsAt: day(1), ...marsa });
    await assign(pm, { promoterId: sp2Id, startsAt: day(0), endsAt: day(1), ...marsa }); // same stand, Aisle 7
    const saved = await inspect(pm, {
      storeName: marsa.storeName,
      location: marsa.location,
      stands: [
        {
          place: 'Aisle 7',
          checks: { stand: 'ok', stock: 'ok', signage: 'ok', promoter: null },
          promoters: [{ id: sp1Id, value: 'ok' }, { id: sp2Id, value: 'issue' }, { id: pmId, value: 'issue' }], // the PM is not on the stand: ignored
        },
      ],
    });
    expect(saved.status).toBe(200);
    const stand = saved.body.stands[0];
    expect(stand.checks.promoter).toBe('issue'); // the stand's summary
    expect(stand.promoters.map((p: { id: string; check: string }) => [p.id, p.check]).sort()).toEqual([[sp1Id, 'ok'], [sp2Id, 'issue']].sort());
    expect(saved.body.issues).toBe(1);

    expect(await ofType(sp1, 'INSPECTION_FEEDBACK')).toEqual([]);
    const told = await ofType(sp2, 'INSPECTION_FEEDBACK');
    expect(told).toHaveLength(1);
    expect(told[0].title).toBe('Contrôle de votre stand : 1 point à corriger');
    expect(told[0].message).toContain('tenue et présence');

    expect((await inspect(pm, { storeName: marsa.storeName, location: marsa.location, stands: [{ place: 'Aisle 7', checks: { stand: 'ok', stock: 'ok', signage: 'ok', promoter: null }, promoters: [{ id: 'bad', value: 'ok' }] }] })).status).toBe(400);
  });
});
