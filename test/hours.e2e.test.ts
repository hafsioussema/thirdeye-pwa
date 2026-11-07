import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as notificationsRoute } from '@/app/api/notifications/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { PATCH as editRoute } from '@/app/api/teams/assignments/[id]/route';
import { GET as hoursRoute } from '@/app/api/teams/hours/route';
import { PUT as fixRoute } from '@/app/api/teams/hours/fixes/route';
import { POST as approveRoute } from '@/app/api/teams/hours/approvals/route';
import { DELETE as reopenRoute } from '@/app/api/teams/hours/approvals/[id]/route';
import { GET as myHoursRoute } from '@/app/api/teams/hours/mine/route';
import { GET as exportRoute } from '@/app/api/teams/reports/attendance/export/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { hhmm, storeClock, storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { weekStartOf } from '@/lib/teams/week';
import { Notification } from '@/models/Notification';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { TeamTimesheet } from '@/models/TeamTimesheet';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

/** Last week, fully over: Monday and the days after it. */
const lastMonday = dayString(addDays(toDay(weekStartOf(storeToday())), -7));
const lastWeek = (n: number) => dayString(addDays(toDay(lastMonday), n));
/** A store time (Tunisia, UTC+1 all year) on a day. */
const at = (day: string, time: string) => new Date(`${day}T${time}:00+01:00`);
const ZERO = '0'.repeat(24);

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

const hours = (c: Client, qs = '') => c.call(hoursRoute, 'GET', `/api/teams/hours${qs}`);
const fix = (c: Client, body: Record<string, unknown>) => c.call(fixRoute, 'PUT', '/api/teams/hours/fixes', { body });
const approve = (c: Client, body: Record<string, unknown>) => c.call(approveRoute, 'POST', '/api/teams/hours/approvals', { body });
const reopen = (c: Client, id: string) => c.call(reopenRoute, 'DELETE', `/api/teams/hours/approvals/${id}`, { params: { id } });
const mine = (c: Client) => c.call(myHoursRoute, 'GET', '/api/teams/hours/mine');
const hoursNotices = async (c: Client) => (await c.call(notificationsRoute, 'GET', '/api/notifications')).body.items.filter((n: { type: string }) => n.type === 'HOURS_UPDATE');

/**
 * A hired PM, two promoters, and Sarah's mission last Monday to Wednesday (09:00 to 17:00): Monday 09:00 to 17:00,
 * Tuesday checked in at 09:10 and never checked out, Wednesday not there.
 */
async function lastWeekTeam() {
  const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const sp1 = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp1@test.dev' });
  const sp2 = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp2@test.dev' });
  await User.updateOne({ _id: sp1._id }, { $set: { name: 'Sarah Ben Ali' } });
  const a = await TeamAssignment.create({
    projectManagerId: pmUser._id, promoterId: sp1._id, createdBy: pmUser._id, startsAt: toDay(lastWeek(0)), endsAt: toDay(lastWeek(2)),
    storeName: 'Monoprix Express La Marsa', place: 'Aisle 7', shift: { from: '09:00', to: '17:00' },
  });
  const base = { assignmentId: a._id, projectManagerId: pmUser._id, promoterId: sp1._id };
  await TeamCheckIn.create([
    { ...base, day: toDay(lastWeek(0)), at: at(lastWeek(0), '09:00'), leftAt: at(lastWeek(0), '17:00'), onSite: true },
    { ...base, day: toDay(lastWeek(1)), at: at(lastWeek(1), '09:10'), onSite: true },
  ]);
  return { pmUser, pm: await loginAs(pmUser.email), sp1Id: String(sp1._id), sp1: await loginAs(sp1.email), sp2: await loginAs(sp2.email), assignmentId: String(a._id) };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init(), TeamCheckIn.init(), TeamHoursFix.init(), TeamTimesheet.init(), Notification.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, TeamAssignment, TeamCheckIn, TeamAbsence, TeamHoursFix, TeamTimesheet, Notification].map((m) => (m as typeof User).deleteMany({})));
});

describe('hours: permission matrix', () => {
  const pmCalls = (c: Client) => [
    hours(c),
    fix(c, { assignmentId: ZERO, day: lastWeek(0), workedMin: 60, note: 'Forgot' }),
    approve(c, { promoterId: ZERO, week: lastMonday }),
    reopen(c, ZERO),
  ];

  it('only a hired project manager handles the hours, only a promoter reads their own', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true, email: `${role}@hours.dev` })).email);
      for (const r of await Promise.all(pmCalls(c))) expect(r.status).toBe(403);
    }
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.PROJECT_MANAGER]) {
      const c = await loginAs((await User.findOne({ role }))?.email ?? (await makeUser(role, { hired: true, email: `${role}@mine.dev` })).email);
      expect((await mine(c)).status).toBe(403);
    }
  });

  it('refuses an applicant project manager with NOT_HIRED', async () => {
    const c = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'applicant-pm@hours.dev' })).email);
    for (const r of await Promise.all(pmCalls(c))) {
      expect(r.status).toBe(403);
      expect(r.body.code).toBe('NOT_HIRED');
    }
  });
});

describe('weekly hours approval', () => {
  it('needs the missing departure set first, then approves, locks the week and tells the promoter', async () => {
    const { pm, sp1, sp1Id, assignmentId } = await lastWeekTeam();
    const week = await hours(pm, `?start=${lastWeek(3)}`);
    expect(week.status).toBe(200);
    expect(week.body.start).toBe(lastMonday);
    const sarah = week.body.promoters[0];
    expect(sarah.promoter.name).toBe('Sarah Ben Ali');
    expect(sarah.state).toBe('to-fix');
    expect(sarah.toFix).toBe(1);
    expect(sarah.totalMin).toBe(480);
    expect(sarah.days.map((d: { state: string; arrival: string | null; departure: string | null }) => [d.state, d.arrival, d.departure])).toEqual([
      ['done', '09:00', '17:00'],
      ['no-departure', '09:10', null],
      ['done', null, null],
    ]);

    expect((await approve(pm, { promoterId: sp1Id, week: lastMonday })).body.code).toBe('HOURS_TO_FIX');
    expect((await fix(pm, { assignmentId, day: lastWeek(1), workedMin: 450 })).status).toBe(400); // the reason is required
    expect((await fix(pm, { assignmentId, day: lastWeek(1), workedMin: 450, note: 'Phone died', projectManagerId: ZERO })).status).toBe(400);
    const set = await fix(pm, { assignmentId, day: lastWeek(1), workedMin: 450, note: 'Phone died, left at 16:40' });
    expect(set.status).toBe(200);
    expect(set.body.fix).toMatchObject({ workedMin: 450, note: 'Phone died, left at 16:40' });
    expect((await hoursNotices(sp1))[0].title).toContain('were set to 7 h 30');

    const ready = (await hours(pm, `?start=${lastMonday}`)).body.promoters[0];
    expect(ready.state).toBe('ready');
    expect(ready.totalMin).toBe(930);
    expect((await approve(pm, { promoterId: sp1Id, week: lastWeek(1) })).status).toBe(400); // not a Monday
    const ok = await approve(pm, { promoterId: sp1Id, week: lastMonday });
    expect(ok.status).toBe(201);
    expect(ok.body.totalMin).toBe(930);
    expect((await approve(pm, { promoterId: sp1Id, week: lastMonday })).body.code).toBe('ALREADY_APPROVED');
    expect((await fix(pm, { assignmentId, day: lastWeek(0), workedMin: 400, note: 'Left early' })).body.code).toBe('WEEK_APPROVED');
    expect((await hoursNotices(sp1)).some((n: { title: string }) => n.title === 'Your hours were approved: 15 h 30')).toBe(true);
    const sheet = (await TeamTimesheet.findById(ok.body.id).lean())!;
    expect(sheet.days.map((d) => [d.workedMin, d.fixed])).toEqual([[480, false], [450, true], [0, false]]);

    // The promoter sees their week, approved, with the note.
    const own = await mine(sp1);
    expect(own.status).toBe(200);
    const w = own.body.find((x: { start: string }) => x.start === lastMonday);
    expect(w.approval.totalMin).toBe(930);
    expect(w.days[1].fixNote).toBe('Phone died, left at 16:40');

    // Reopened, the week can be corrected again.
    expect((await reopen(pm, ok.body.id)).status).toBe(200);
    expect((await hours(pm, `?start=${lastMonday}`)).body.promoters[0].state).toBe('ready');
    expect((await fix(pm, { assignmentId, day: lastWeek(1), workedMin: null })).body.fix).toBeNull();
    expect((await hours(pm, `?start=${lastMonday}`)).body.promoters[0].state).toBe('to-fix');
  });

  it("never shows or changes another manager's team, and never a later day", async () => {
    const { pm, sp1Id, sp2, assignmentId } = await lastWeekTeam();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other-pm@hours.dev' })).email);
    expect((await hours(other, `?start=${lastMonday}`)).body.promoters).toEqual([]);
    expect((await fix(other, { assignmentId, day: lastWeek(1), workedMin: 450, note: 'Phone died' })).status).toBe(404);
    expect((await approve(other, { promoterId: sp1Id, week: lastMonday })).status).toBe(404);
    await fix(pm, { assignmentId, day: lastWeek(1), workedMin: 450, note: 'Phone died' });
    const ok = await approve(pm, { promoterId: sp1Id, week: lastMonday });
    expect((await reopen(other, ok.body.id)).status).toBe(404);
    expect(await TeamTimesheet.countDocuments()).toBe(1);
    expect((await mine(sp2)).body).toEqual([]);
    expect((await fix(pm, { assignmentId, day: lastWeek(5), workedMin: 60, note: 'Not a day of it' })).status).toBe(400);
  });

  it('waits for the end of a shift still running today', async () => {
    const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
    const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp1@test.dev' });
    const pm = await loginAs(pmUser.email);
    const { minutes } = storeClock(new Date());
    const today = storeToday();
    const r = await pm.call(assignRoute, 'POST', '/api/teams/assignments', {
      body: { promoterId: String(sp._id), startsAt: today, endsAt: today, storeName: 'Carrefour Lac 2', shift: { from: hhmm(Math.max(0, minutes - 5)), to: hhmm(Math.min(23 * 60 + 59, minutes + 120)) } },
    });
    expect(r.status).toBe(201);
    const p = (await hours(pm)).body.promoters[0];
    expect(p.state).toBe('open');
    expect((await approve(pm, { promoterId: String(sp._id), week: weekStartOf(today) })).body.code).toBe('NOT_FINISHED');
    expect((await fix(pm, { assignmentId: r.body.id, day: dayString(addDays(toDay(today), 1)), workedMin: 60, note: 'Ahead' })).status).toBe(400);
  });

  it('puts the hours that count, the note and the approval in the CSV', async () => {
    const { pm, sp1Id, assignmentId } = await lastWeekTeam();
    await fix(pm, { assignmentId, day: lastWeek(1), workedMin: 450, note: 'Phone died' });
    const ok = await approve(pm, { promoterId: sp1Id, week: lastMonday });
    const csv = await pm.call(exportRoute, 'GET', `/api/teams/reports/attendance/export?from=${lastMonday}&to=${lastWeek(2)}`);
    const lines = String(csv.body).replace(/^﻿/, '').trim().split('\r\n');
    const head = lines[0].split(';');
    expect(head).toEqual(expect.arrayContaining(['Hours that count (h:mm)', 'Correction note', 'Week approved on']));
    const tuesday = lines[2].split(';');
    expect(tuesday[head.indexOf('Hours that count (h:mm)')]).toBe('7:30');
    expect(tuesday[head.indexOf('Correction note')]).toBe('Phone died');
    expect(tuesday[head.indexOf('Week approved on')]).toBe(ok.body.approvedAt.slice(0, 10));
    expect(Types.ObjectId.isValid(ok.body.id)).toBe(true);
  });
});

describe('hours: an approved week takes no new working day', () => {
  it('adding or extending a mission into it is refused until the week is reopened', async () => {
    const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
    const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp-week@test.dev' });
    const pm = await loginAs(pmUser.email);
    const today = storeToday();
    // This week's hours approved early (say the mission ended yesterday).
    const sheet = await TeamTimesheet.create({ projectManagerId: pmUser._id, promoterId: sp._id, week: toDay(weekStartOf(today)), totalMin: 480, days: [], approvedAt: new Date() });
    const add = await pm.call(assignRoute, 'POST', '/api/teams/assignments', { body: { promoterId: String(sp._id), startsAt: today, endsAt: today, storeName: 'Carrefour Lac 2' } });
    expect(add.status).toBe(409);
    expect(add.body.code).toBe('WEEK_APPROVED');
    // Next week is not approved: fine. Pulling its start back into this week is not.
    const nextMonday = dayString(addDays(toDay(weekStartOf(today)), 7));
    const next = await pm.call(assignRoute, 'POST', '/api/teams/assignments', { body: { promoterId: String(sp._id), startsAt: nextMonday, endsAt: nextMonday, storeName: 'Carrefour Lac 2' } });
    expect(next.status).toBe(201);
    const id = next.body.id as string;
    expect((await pm.call(editRoute, 'PATCH', `/api/teams/assignments/${id}`, { params: { id }, body: { startsAt: today } })).body.code).toBe('WEEK_APPROVED');
    // Reopened: the day can be added.
    expect((await reopen(pm, String(sheet._id))).status).toBe(200);
    expect((await pm.call(editRoute, 'PATCH', `/api/teams/assignments/${id}`, { params: { id }, body: { startsAt: today } })).status).toBe(200);
  });
});
