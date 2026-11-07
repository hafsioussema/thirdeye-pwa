import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as notificationsRoute } from '@/app/api/notifications/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { GET as missionsRoute } from '@/app/api/teams/missions/route';
import { GET as teamSwapsRoute, POST as askRoute } from '@/app/api/teams/swaps/route';
import { GET as mineRoute } from '@/app/api/teams/swaps/mine/route';
import { GET as colleaguesRoute } from '@/app/api/teams/swaps/colleagues/route';
import { DELETE as cancelRoute } from '@/app/api/teams/swaps/[id]/route';
import { PATCH as endRoute } from '@/app/api/teams/assignments/[id]/end/route';
import { POST as offRoute } from '@/app/api/teams/unavailability/route';
import { PATCH as answerRoute } from '@/app/api/teams/swaps/[id]/answer/route';
import { PATCH as decideRoute } from '@/app/api/teams/swaps/[id]/decision/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { Notification } from '@/models/Notification';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamSwap } from '@/models/TeamSwap';
import { TeamUnavailability } from '@/models/TeamUnavailability';
import { User } from '@/models/User';
import { swapDayOver } from '@/lib/teams/swaps';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (n: number) => dayString(addDays(toDay(storeToday()), n));
const ZERO = '0'.repeat(24);
const marsa = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 }, place: 'Aisle 7' };

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const ask = (c: Client, body: Record<string, unknown>) => c.call(askRoute, 'POST', '/api/teams/swaps', { body });
const mine = (c: Client) => c.call(mineRoute, 'GET', '/api/teams/swaps/mine');
const colleagues = (c: Client, assignmentId: string, d: string) => c.call(colleaguesRoute, 'GET', `/api/teams/swaps/colleagues?assignmentId=${assignmentId}&day=${d}`);
const answer = (c: Client, id: string, accept: boolean) => c.call(answerRoute, 'PATCH', `/api/teams/swaps/${id}/answer`, { params: { id }, body: { accept } });
const decide = (c: Client, id: string, approve: boolean) => c.call(decideRoute, 'PATCH', `/api/teams/swaps/${id}/decision`, { params: { id }, body: { approve } });
const cancel = (c: Client, id: string) => c.call(cancelRoute, 'DELETE', `/api/teams/swaps/${id}`, { params: { id } });
const teamSwaps = (c: Client) => c.call(teamSwapsRoute, 'GET', '/api/teams/swaps');
const swapNotices = async (c: Client) => (await c.call(notificationsRoute, 'GET', '/api/notifications')).body.items.filter((n: { type: string }) => n.type === 'SWAP_REQUEST');

/** A PM with three promoters: Sarah on a mission in 1 to 3 days, Amel in the team on another day, Karim outside it. */
async function setup() {
  const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const [sarah, amel, karim] = await Promise.all(['sarah', 'amel', 'karim'].map((n) => makeUser(Role.SALES_PROMOTER, { hired: true, email: `${n}@test.dev` })));
  await Promise.all([[sarah, 'Sarah Ben Ali'], [amel, 'Amel Trabelsi'], [karim, 'Karim Outside']].map(([u, name]) => User.updateOne({ _id: (u as typeof sarah)._id }, { $set: { name } })));
  const pm = await loginAs(pmUser.email);
  const a = await pm.call(assignRoute, 'POST', '/api/teams/assignments', { body: { promoterId: String(sarah._id), startsAt: day(1), endsAt: day(3), ...marsa, shift: { from: '10:00', to: '18:00' }, goals: { sales: 12 } } });
  const b = await pm.call(assignRoute, 'POST', '/api/teams/assignments', { body: { promoterId: String(amel._id), startsAt: day(6), endsAt: day(6), storeName: 'Carrefour Lac 2' } });
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  return {
    pm, pmUser, assignmentId: a.body.id as string,
    sarah: await loginAs(sarah.email), amel: await loginAs(amel.email), karim: await loginAs(karim.email),
    sarahId: String(sarah._id), amelId: String(amel._id), karimId: String(karim._id),
  };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init(), TeamSwap.init(), TeamCheckIn.init(), Notification.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, TeamAssignment, TeamSwap, TeamCheckIn, TeamAbsence, TeamUnavailability, Notification].map((m) => (m as typeof User).deleteMany({})));
});

describe('day swaps: permission matrix', () => {
  it('promoters ask and answer, a hired project manager decides', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.PROJECT_MANAGER]) {
      const c = await loginAs((await makeUser(role, { hired: true, email: `${role}@swap.dev` })).email);
      expect((await ask(c, { assignmentId: ZERO, day: day(1), toId: ZERO })).status).toBe(403);
      expect((await mine(c)).status).toBe(403);
      expect((await colleagues(c, ZERO, day(1))).status).toBe(403);
      expect((await answer(c, ZERO, true)).status).toBe(403);
      expect((await cancel(c, ZERO)).status).toBe(403);
    }
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await User.findOne({ role }))?.email ?? (await makeUser(role, { hired: true, email: `${role}@decide.dev` })).email);
      expect((await teamSwaps(c)).status).toBe(403);
      expect((await decide(c, ZERO, true)).status).toBe(403);
    }
    const applicant = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'applicant@swap.dev' })).email);
    expect((await teamSwaps(applicant)).body.code).toBe('NOT_HIRED');
    expect((await decide(applicant, ZERO, true)).body.code).toBe('NOT_HIRED');
  });
});

describe('day swaps', () => {
  it('asked to a free team colleague, accepted, approved: the day moves and the mission is split', async () => {
    const { pm, sarah, amel, karim, assignmentId, amelId, karimId, sarahId } = await setup();
    // Only free colleagues of the same team.
    expect((await colleagues(sarah, assignmentId, day(2))).body).toEqual([{ id: amelId, name: 'Amel Trabelsi' }]);
    expect((await ask(sarah, { assignmentId, day: day(2), toId: karimId })).body.code).toBe('NOT_FREE');
    expect((await ask(sarah, { assignmentId, day: day(5), toId: amelId })).status).toBe(400); // not a day of the mission
    expect((await ask(karim, { assignmentId, day: day(2), toId: amelId })).status).toBe(404); // not their mission
    expect((await ask(sarah, { assignmentId, day: day(2), toId: amelId, fromId: karimId })).status).toBe(400);

    const asked = await ask(sarah, { assignmentId, day: day(2), toId: amelId, note: 'Exam that morning' });
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ status: 'asked', from: { name: 'Sarah Ben Ali' }, to: { name: 'Amel Trabelsi' }, storeName: 'Monoprix Express La Marsa', shift: { from: '10:00', to: '18:00' } });
    expect((await ask(sarah, { assignmentId, day: day(2), toId: amelId })).body.code).toBe('ALREADY_ASKED');
    expect((await swapNotices(amel))[0].title).toContain('Sarah Ben Ali asks you to take their day');
    expect((await mine(amel)).body.received).toHaveLength(1);
    expect((await decide(pm, asked.body.id, true)).body.code).toBe('NOT_WAITING'); // Amel has not answered
    expect((await answer(karim, asked.body.id, true)).status).toBe(404);

    expect((await answer(amel, asked.body.id, true)).body.status).toBe('accepted');
    expect((await answer(amel, asked.body.id, true)).body.code).toBe('ALREADY_ANSWERED');
    expect((await teamSwaps(pm)).body.waiting).toHaveLength(1);
    expect((await swapNotices(pm))[0].title).toBe('Day swap to approve: Sarah Ben Ali to Amel Trabelsi');

    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'other@swap.dev' })).email);
    expect((await decide(other, asked.body.id, true)).status).toBe(404);
    expect((await teamSwaps(other)).body.waiting).toEqual([]);

    const done = await decide(pm, asked.body.id, true);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('approved');
    // Sarah keeps day 1 and day 3, Amel works day 2 on the same stand, hours and goals.
    const sarahRows = await TeamAssignment.find({ promoterId: sarahId, cancelledAt: null }).sort({ startsAt: 1 }).lean();
    expect(sarahRows.map((r) => [dayString(r.startsAt), dayString(r.endsAt)])).toEqual([[day(1), day(1)], [day(3), day(3)]]);
    expect(sarahRows[1]).toMatchObject({ storeName: marsa.storeName, place: 'Aisle 7', shift: { from: '10:00', to: '18:00' } });
    const amelDay = await TeamAssignment.findOne({ promoterId: amelId, startsAt: toDay(day(2)) }).lean();
    expect(amelDay).toMatchObject({ endsAt: toDay(day(2)), storeName: marsa.storeName, place: 'Aisle 7', shift: { from: '10:00', to: '18:00' }, goals: { sales: 12 } });
    expect(String(amelDay!.projectManagerId)).toBe(String((await User.findOne({ role: Role.PROJECT_MANAGER, email: 'project_manager@test.dev' }))!._id));
    expect((await decide(pm, asked.body.id, false)).body.code).toBe('NOT_WAITING');
    expect((await swapNotices(sarah)).some((n: { title: string }) => n.title.startsWith('Day swap approved'))).toBe(true);
    expect((await swapNotices(amel)).some((n: { title: string }) => n.title.startsWith('You work on'))).toBe(true);
    // Amel's missions list now has that day.
    const amelMissions = await amel.call(missionsRoute, 'GET', '/api/teams/missions');
    expect(amelMissions.body.upcoming.some((m: { startsAt: string }) => m.startsAt === day(2))).toBe(true);
  });

  it('declined, cancelled or refused, nothing moves; an end day shortens the mission', async () => {
    const { pm, sarah, amel, assignmentId, amelId, sarahId } = await setup();
    const one = await ask(sarah, { assignmentId, day: day(1), toId: amelId });
    expect((await answer(amel, one.body.id, false)).body.status).toBe('declined');
    expect((await swapNotices(sarah)).some((n: { title: string }) => n.title.includes('cannot take your day'))).toBe(true);
    // A new request for the same day is possible once the first is closed.
    const two = await ask(sarah, { assignmentId, day: day(1), toId: amelId });
    expect(two.status).toBe(201);
    expect((await cancel(sarah, two.body.id)).body.status).toBe('cancelled');
    expect((await answer(amel, two.body.id, true)).body.code).toBe('ALREADY_ANSWERED');
    const three = await ask(sarah, { assignmentId, day: day(1), toId: amelId });
    await answer(amel, three.body.id, true);
    expect((await decide(pm, three.body.id, false)).body.status).toBe('refused');
    expect((await cancel(sarah, three.body.id)).body.code).toBe('ALREADY_DECIDED');
    expect(await TeamAssignment.countDocuments({ promoterId: amelId })).toBe(1);

    // The first day of the mission: it starts a day later.
    const four = await ask(sarah, { assignmentId, day: day(1), toId: amelId });
    await answer(amel, four.body.id, true);
    expect((await decide(pm, four.body.id, true)).status).toBe(200);
    const left = await TeamAssignment.findOne({ promoterId: sarahId, cancelledAt: null }).lean();
    expect([dayString(left!.startsAt), dayString(left!.endsAt)]).toEqual([day(2), day(3)]);
  });

  it('a second swap of the same mission still goes through after the first split it', async () => {
    const { pm, pmUser, sarah, amel, karim, assignmentId, amelId, karimId, sarahId } = await setup();
    // Karim joins the team (a mission later on), so both can take a day.
    await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: karimId, createdBy: pmUser._id, startsAt: toDay(day(8)), endsAt: toDay(day(8)), storeName: 'Carrefour Lac 2' });
    await TeamAssignment.updateOne({ _id: assignmentId }, { $set: { endsAt: toDay(day(4)) } });
    const first = await ask(sarah, { assignmentId, day: day(2), toId: amelId });
    const second = await ask(sarah, { assignmentId, day: day(3), toId: karimId });
    expect(second.status).toBe(201);
    await answer(amel, first.body.id, true);
    await answer(karim, second.body.id, true);
    expect((await decide(pm, first.body.id, true)).status).toBe(200); // splits: day 1, then days 3 to 4
    const r = await decide(pm, second.body.id, true);
    expect(r.status).toBe(200);
    const sarahRows = await TeamAssignment.find({ promoterId: sarahId, cancelledAt: null }).sort({ startsAt: 1 }).lean();
    expect(sarahRows.map((x) => [dayString(x.startsAt), dayString(x.endsAt)])).toEqual([[day(1), day(1)], [day(4), day(4)]]);
  });

  it('a request that no longer makes sense expires: mission ended by the manager, or the day is over', async () => {
    const { pm, sarah, amel, assignmentId, amelId } = await setup();
    const asked = await ask(sarah, { assignmentId, day: day(2), toId: amelId });
    await answer(amel, asked.body.id, true);
    // The manager cancels Sarah's mission (not started yet): nothing is left to approve.
    expect((await pm.call(endRoute, 'PATCH', `/api/teams/assignments/${assignmentId}/end`, { params: { id: assignmentId } })).status).toBe(200);
    expect((await teamSwaps(pm)).body.waiting).toEqual([]);
    expect((await teamSwaps(pm)).body.decided[0].status).toBe('expired');
    expect((await mine(amel)).body.received[0].status).toBe('expired');
    expect((await decide(pm, asked.body.id, true)).body.code).toBe('EXPIRED');

    // A past day still open (asked yesterday for yesterday) expires too.
    const old = await TeamAssignment.create({ projectManagerId: (await User.findOne({ email: 'project_manager@test.dev' }))!._id, promoterId: amelId, createdBy: amelId, startsAt: toDay(day(-1)), endsAt: toDay(day(-1)) });
    const stale = await TeamSwap.create({ assignmentId: old._id, projectManagerId: old.projectManagerId, fromId: amelId, toId: (await User.findOne({ email: 'sarah@test.dev' }))!._id, day: toDay(day(-1)) });
    expect((await answer(sarah, String(stale._id), true)).body.code).toBe('EXPIRED');
  });

  it('the colleague accepts only when free, and can withdraw until the manager decides', async () => {
    const { pm, pmUser, sarah, amel, karim, assignmentId, amelId, karimId } = await setup();
    // Karim (now in the team) also asks Amel for day 2.
    const k = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: karimId, createdBy: pmUser._id, startsAt: toDay(day(2)), endsAt: toDay(day(2)), storeName: 'Carrefour Lac 2' });
    const one = await ask(sarah, { assignmentId, day: day(2), toId: amelId });
    const two = await ask(karim, { assignmentId: String(k._id), day: day(2), toId: amelId });
    expect(two.status).toBe(201);
    expect((await answer(amel, one.body.id, true)).body.status).toBe('accepted');
    // The same day twice: no.
    expect((await answer(amel, two.body.id, true)).body.code).toBe('BUSY');
    // Once she took a day, she is no longer offered as free that day, and cannot say she can't work then.
    expect((await colleagues(karim, String(k._id), day(2))).body).toEqual([]);
    expect((await amel.call(offRoute, 'POST', '/api/teams/unavailability', { body: { startsAt: day(2), endsAt: day(2) } })).body.code).toBe('HAS_SWAP');
    // Something came up: she withdraws, Sarah is told, the manager has nothing left to approve.
    expect((await answer(amel, one.body.id, false)).body.status).toBe('declined');
    expect((await swapNotices(sarah)).some((n: { title: string }) => n.title.includes('cannot take your day'))).toBe(true);
    expect((await teamSwaps(pm)).body.waiting).toEqual([]);
    expect((await answer(amel, one.body.id, true)).body.code).toBe('ALREADY_ANSWERED');
    // Now free again, she can take Karim's.
    expect((await answer(amel, two.body.id, true)).body.status).toBe('accepted');
  });

  it('refuses at decision time when the colleague is no longer free', async () => {
    const { pm, sarah, amel, assignmentId, amelId } = await setup();
    const asked = await ask(sarah, { assignmentId, day: day(2), toId: amelId });
    await answer(amel, asked.body.id, true);
    await TeamUnavailability.create({ promoterId: amelId, startsAt: toDay(day(2)), endsAt: toDay(day(2)) });
    expect((await decide(pm, asked.body.id, true)).body.code).toBe('PROMOTER_UNAVAILABLE');
    expect((await TeamSwap.findById(asked.body.id).lean())!.status).toBe('accepted');
    expect(await TeamAssignment.countDocuments({ _id: assignmentId, startsAt: toDay(day(1)), endsAt: toDay(day(3)) })).toBe(1);
  });
});

describe('day swaps: when a day is over', () => {
  it('a past day, or today once the shift ended (store time)', () => {
    const at = new Date('2026-11-10T16:59:00+01:00');
    expect(swapDayOver('2026-11-09', { to: '17:00' }, at)).toBe(true);
    expect(swapDayOver('2026-11-10', { to: '17:00' }, at)).toBe(false);
    expect(swapDayOver('2026-11-10', { to: '17:00' }, new Date('2026-11-10T17:00:00+01:00'))).toBe(true);
    expect(swapDayOver('2026-11-11', { to: '09:00' }, at)).toBe(false);
  });
});
