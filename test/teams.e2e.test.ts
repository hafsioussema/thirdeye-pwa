import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { PATCH as endRoute } from '@/app/api/teams/assignments/[id]/end/route';
import { POST as evaluateRoute } from '@/app/api/teams/assignments/[id]/evaluation/route';
import { GET as notificationsRoute } from '@/app/api/notifications/route';
import { PATCH as updateRoute } from '@/app/api/teams/assignments/[id]/route';
import { POST as replaceRoute } from '@/app/api/teams/assignments/[id]/replace/route';
import { PATCH as spotRoute } from '@/app/api/teams/assignments/[id]/spot/route';
import { GET as listInspectionsRoute, POST as saveInspectionRoute } from '@/app/api/teams/inspections/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { GET as availableRoute } from '@/app/api/teams/available-promoters/route';
import { GET as myTeamRoute } from '@/app/api/teams/me/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { addDays, dayString, today } from '@/lib/teams/days';
import { Evaluation } from '@/models/Evaluation';
import { Notification } from '@/models/Notification';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { StoreInspection } from '@/models/StoreInspection';
import { TeamAssignment } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

/** A day relative to today, as the API expects it. */
const day = (offset: number) => dayString(addDays(today(), offset));
/** Default email of makeUser(role). */
const email = (role: Role) => `${role.toLowerCase()}@test.dev`;

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

const myTeam = (c: Client) => c.call(myTeamRoute, 'GET', '/api/teams/me');
const available = (c: Client, qs = '') => c.call(availableRoute, 'GET', `/api/teams/available-promoters${qs}`);
const assign = (c: Client, body: Record<string, unknown>) => c.call(assignRoute, 'POST', '/api/teams/assignments', { body });
const update = (c: Client, id: string, body: Record<string, unknown>) => c.call(updateRoute, 'PATCH', `/api/teams/assignments/${id}`, { params: { id }, body });
const end = (c: Client, id: string) => c.call(endRoute, 'PATCH', `/api/teams/assignments/${id}/end`, { params: { id } });
const replace = (c: Client, id: string, body: Record<string, unknown>) =>
  c.call(replaceRoute, 'POST', `/api/teams/assignments/${id}/replace`, { params: { id }, body });
const setSpot = (c: Client, id: string, body: Record<string, unknown>) =>
  c.call(spotRoute, 'PATCH', `/api/teams/assignments/${id}/spot`, { params: { id }, body });
const inspections = (c: Client) => c.call(listInspectionsRoute, 'GET', '/api/teams/inspections');
const inspect = (c: Client, body: Record<string, unknown>) => c.call(saveInspectionRoute, 'POST', '/api/teams/inspections', { body });
const allOk = { stand: 'ok', stock: 'ok', signage: 'ok', promoter: 'ok' };
const evaluate = (c: Client, id: string, body: Record<string, unknown>) => c.call(evaluateRoute, 'POST', `/api/teams/assignments/${id}/evaluation`, { params: { id }, body });
const goodDay = { rating: 4, attended: true, onTime: true, incidents: 0, hours: 8 };

/** A hired PM (logged in) and a hired promoter. */
async function team() {
  const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
  const sp = await makeUser(Role.SALES_PROMOTER, { hired: true });
  return { pm: await loginAs(pm.email), spId: String(sp._id) };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init(), StoreInspection.init(), Evaluation.init(), ProfessionalProfile.init(), Notification.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), TeamAssignment.deleteMany({}), StoreInspection.deleteMany({}), Evaluation.deleteMany({}), ProfessionalProfile.deleteMany({}), Notification.deleteMany({})]);
});

describe('teams: access', () => {
  it('only a hired project manager can use the team routes', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.SALES_PROMOTER]) {
      const u = await makeUser(role, { hired: true });
      const c = await loginAs(u.email);
      expect((await myTeam(c)).status).toBe(403);
      expect((await available(c)).status).toBe(403);
      expect((await assign(c, { promoterId: String(u._id), startsAt: day(1), endsAt: day(2) })).status).toBe(403);
      expect((await replace(c, String(u._id), { promoterId: String(u._id) })).status).toBe(403);
      expect((await setSpot(c, String(u._id), { spot: { x: 0.5, y: 0.5 } })).status).toBe(403);
      expect((await update(c, String(u._id), { endsAt: day(2) })).status).toBe(403);
      expect((await inspections(c)).status).toBe(403);
      expect((await inspect(c, { storeName: 'MG Maxi', location: { lat: 36.87, lng: 10.3 }, stands: [{ place: null, checks: allOk }] })).status).toBe(403);
    }
  });

  it('blocks an applicant project manager with NOT_HIRED', async () => {
    const pm = await makeUser(Role.PROJECT_MANAGER);
    const sp = await makeUser(Role.SALES_PROMOTER, { hired: true });
    const c = await loginAs(pm.email);
    const someId = String(sp._id);
    for (const res of [await myTeam(c), await available(c), await assign(c, { promoterId: someId, startsAt: day(1), endsAt: day(2) }), await replace(c, someId, { promoterId: someId }), await setSpot(c, someId, { spot: null }), await update(c, someId, { endsAt: day(2) }), await inspections(c), await inspect(c, { storeName: 'MG Maxi', location: { lat: 36.87, lng: 10.3 }, stands: [{ place: null, checks: allOk }] })]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_HIRED');
    }
  });

  it("a PM never sees or changes another PM's team", async () => {
    const { pm, spId } = await team();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true })).email);
    const row = (await assign(pm, { promoterId: spId, startsAt: day(1), endsAt: day(3) })).body;
    expect((await myTeam(other)).body).toEqual([]);
    expect((await end(other, row.id)).status).toBe(404);
    const stranger = await makeUser(Role.SALES_PROMOTER, { email: 'stranger@test.dev', hired: true });
    expect((await replace(other, row.id, { promoterId: String(stranger._id) })).status).toBe(404);
    expect((await setSpot(other, row.id, { spot: { x: 0.5, y: 0.5 } })).status).toBe(404);
    expect((await update(other, row.id, { endsAt: day(5) })).status).toBe(404);
    expect((await TeamAssignment.findById(row.id).lean())!.cancelledAt).toBeFalsy();
    expect(dayString((await TeamAssignment.findById(row.id).lean())!.endsAt)).toBe(day(3));
    expect(await TeamAssignment.countDocuments()).toBe(1);
  });
});

describe('teams: assignments', () => {
  it('adds a hired promoter and lists them in the team', async () => {
    const { pm, spId } = await team();
    await User.updateOne({ _id: spId }, { $set: { phone: '+216 20 000 000', skills: ['tasting'] } });

    const res = await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(4), place: 'Aisle 7' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'active', startsAt: day(0), endsAt: day(4), place: 'Aisle 7' });

    const list = await myTeam(pm);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].promoter).toEqual({ id: spId, name: Role.SALES_PROMOTER, skills: ['tasting'], isActive: true, phone: '+216 20 000 000' });
    expect(JSON.stringify(list.body)).not.toMatch(/email|passwordHash/);
  });

  it('refuses smuggled fields, bad ids and bad dates', async () => {
    const { pm, spId } = await team();
    const ok = { promoterId: spId, startsAt: day(1), endsAt: day(2) };
    expect((await assign(pm, { ...ok, projectManagerId: spId })).status).toBe(400);
    expect((await assign(pm, { ...ok, promoterId: 'nope' })).status).toBe(400);
    expect((await assign(pm, { ...ok, startsAt: '2026-02-30' })).status).toBe(400);
    expect((await assign(pm, { ...ok, endsAt: day(0) })).status).toBe(400); // before startsAt
    expect((await assign(pm, { ...ok, startsAt: day(-1) })).status).toBe(400); // in the past
    expect((await end(pm, 'nope')).status).toBe(400);
    expect(await TeamAssignment.countDocuments()).toBe(0);
  });

  it('only accepts active sales promoters (no HR approval needed)', async () => {
    const { pm } = await team();
    const gone = await makeUser(Role.SALES_PROMOTER, { email: 'gone@test.dev', hired: true });
    await User.updateOne({ _id: gone._id }, { $set: { isActive: false } });
    const otherPm = await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true });
    for (const u of [gone, otherPm]) {
      expect((await assign(pm, { promoterId: String(u._id), startsAt: day(1), endsAt: day(2) })).status).toBe(404);
    }
    expect(await TeamAssignment.countDocuments()).toBe(0);
  });

  it('refuses overlapping periods for the same promoter, across teams', async () => {
    const { pm, spId } = await team();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true })).email);
    expect((await assign(pm, { promoterId: spId, startsAt: day(2), endsAt: day(5) })).status).toBe(201);

    const clash = await assign(other, { promoterId: spId, startsAt: day(5), endsAt: day(8) }); // shares day 5
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe('ASSIGNMENT_CONFLICT');
    expect((await assign(other, { promoterId: spId, startsAt: day(6), endsAt: day(8) })).status).toBe(201);
  });

  it('never double-books a promoter under concurrent requests', async () => {
    const { pm, spId } = await team();
    const body = { promoterId: spId, startsAt: day(1), endsAt: day(3) };
    const results = await Promise.all([assign(pm, body), assign(pm, body), assign(pm, body)]);
    const createdCount = results.filter((r) => r.status === 201).length;
    expect(createdCount).toBeLessThanOrEqual(1);
    expect(await TeamAssignment.countDocuments()).toBe(createdCount);
  });

  it('cancels a planned assignment and ends an active one, keeping history', async () => {
    const { pm, spId } = await team();
    const planned = (await assign(pm, { promoterId: spId, startsAt: day(3), endsAt: day(4) })).body;
    const cancelled = await end(pm, planned.id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect((await assign(pm, { promoterId: spId, startsAt: day(3), endsAt: day(4) })).status).toBe(201); // days are free again

    const active = (await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(1) })).body;
    const ended = await end(pm, active.id);
    expect(ended.body).toMatchObject({ status: 'ended', endsAt: day(0) });
    expect(ended.body.promoter.phone).toBeNull(); // contact details only while current
    expect((await end(pm, active.id)).status).toBe(409);
    expect(await TeamAssignment.countDocuments()).toBe(3);
  });

  it('stores the stand pin for the Team map and validates it', async () => {
    const { pm, spId } = await team();
    const ok = { promoterId: spId, startsAt: day(1), endsAt: day(2) };
    expect((await assign(pm, { ...ok, location: { lat: 36.8781, lng: 10.3247 } })).status).toBe(400); // pin needs a store
    expect((await assign(pm, { ...ok, storeName: 'X', location: { lat: 91, lng: 10 } })).status).toBe(400);
    expect((await assign(pm, { ...ok, storeName: 'X', location: { lat: 36.8, lng: 10.3, extra: 1 } })).status).toBe(400);

    const res = await assign(pm, { ...ok, storeName: 'Carrefour La Marsa', location: { lat: 36.8781, lng: 10.3247 }, place: 'Aisle 7' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ storeName: 'Carrefour La Marsa', location: { lat: 36.8781, lng: 10.3247 }, place: 'Aisle 7' });
    expect((await myTeam(pm)).body[0].location).toEqual({ lat: 36.8781, lng: 10.3247 });
  });

  it('stores the real building outline next to the pin', async () => {
    const { pm, spId } = await team();
    const pin = { storeName: 'Monoprix Tunis', location: { lat: 36.8018, lng: 10.1834 } };
    const ring = [[10.1831, 36.8016], [10.1837, 36.8016], [10.1837, 36.8021], [10.1831, 36.8021], [10.1831, 36.8016]];
    const ok = { promoterId: spId, startsAt: day(1), endsAt: day(2) };
    expect((await assign(pm, { ...ok, footprint: ring })).status).toBe(400); // an outline needs its pin
    expect((await assign(pm, { ...ok, ...pin, footprint: [[10.4, 36.8], [10.41, 36.8], [10.41, 36.81]] })).status).toBe(400); // far away
    expect((await assign(pm, { ...ok, ...pin, footprint: [[10.18, 36.8]] })).status).toBe(400); // not a ring

    const res = await assign(pm, { ...ok, ...pin, footprint: ring });
    expect(res.status).toBe(201);
    expect(res.body.footprint).toEqual(ring);
    expect((await myTeam(pm)).body[0].footprint).toEqual(ring);
  });

  it('shows a promoter deactivated by HR as inactive', async () => {
    const { pm, spId } = await team();
    await assign(pm, { promoterId: spId, startsAt: day(1), endsAt: day(2) });
    await User.updateOne({ _id: spId }, { $set: { isActive: false } });
    expect((await myTeam(pm)).body[0].promoter.isActive).toBe(false);
  });
});

describe('teams: changing an assignment', () => {
  const store = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 } };

  it('changes the days of a planned assignment and moves it to another stand of the store, with its spot', async () => {
    const { pm, spId } = await team();
    const otherId = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp2@test.dev', hired: true }))._id);
    const placed = (await assign(pm, { promoterId: otherId, startsAt: day(0), endsAt: day(9), ...store, place: 'Ooredoo' })).body;
    await setSpot(pm, placed.id, { spot: { x: 0.2, y: 0.4 } });
    const row = (await assign(pm, { promoterId: spId, startsAt: day(2), endsAt: day(4), ...store, place: 'Aisle 7' })).body;

    const res = await update(pm, row.id, { startsAt: day(3), endsAt: day(8), place: 'ooredoo' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: row.id, startsAt: day(3), endsAt: day(8), place: 'ooredoo', floorSpot: { x: 0.2, y: 0.4 }, storeName: store.storeName });
    // No place: placed from its name again.
    const none = await update(pm, row.id, { place: null });
    expect(none.body).toMatchObject({ place: null, floorSpot: null });
  });

  it('keeps the first day of a started assignment and never goes into the past', async () => {
    const { pm, spId } = await team();
    const row = (await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(4) })).body;
    expect((await update(pm, row.id, { startsAt: day(1) })).status).toBe(400); // started today
    expect((await update(pm, row.id, { endsAt: day(-1) })).status).toBe(400);
    expect((await update(pm, row.id, { endsAt: day(10) })).body).toMatchObject({ status: 'active', endsAt: day(10) }); // extended
    expect((await update(pm, row.id, { startsAt: day(0), endsAt: day(0) })).body).toMatchObject({ startsAt: day(0), endsAt: day(0) }); // same first day is fine

    const planned = (await assign(pm, { promoterId: String((await makeUser(Role.SALES_PROMOTER, { email: 'sp2@test.dev', hired: true }))._id), startsAt: day(3), endsAt: day(4) })).body;
    expect((await update(pm, planned.id, { startsAt: day(-1) })).status).toBe(400);
    expect((await update(pm, planned.id, { startsAt: day(5) })).status).toBe(400); // after its last day
  });

  it("refuses days that overlap the promoter's other assignment, ended assignments and smuggled fields", async () => {
    const { pm, spId } = await team();
    const first = (await assign(pm, { promoterId: spId, startsAt: day(1), endsAt: day(2) })).body;
    const second = (await assign(pm, { promoterId: spId, startsAt: day(5), endsAt: day(6) })).body;
    const clash = await update(pm, first.id, { endsAt: day(5) });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe('ASSIGNMENT_CONFLICT');
    expect((await update(pm, first.id, { endsAt: day(4) })).status).toBe(200);
    expect((await update(pm, second.id, { promoterId: spId })).status).toBe(400);
    expect((await update(pm, second.id, { storeName: 'Elsewhere' })).status).toBe(400);
    expect((await update(pm, second.id, {})).status).toBe(400);
    expect((await update(pm, 'nope', { endsAt: day(9) })).status).toBe(400);
    await end(pm, second.id); // planned: cancelled
    expect((await update(pm, second.id, { endsAt: day(9) })).status).toBe(409);
  });
});

describe('teams: replacement', () => {
  const store = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 }, place: 'Aisle 7' };

  /** A PM with an assignment that started two days ago (inserted as it would be after those days) and a free promoter. */
  async function absent() {
    const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
    const sick = await makeUser(Role.SALES_PROMOTER, { email: 'sick@test.dev', hired: true });
    const cover = await makeUser(Role.SALES_PROMOTER, { email: 'cover@test.dev', hired: true });
    const row = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: sick._id, startsAt: addDays(today(), -2), endsAt: addDays(today(), 3), ...store, createdBy: pmUser._id });
    return { pm: await loginAs(pmUser.email), id: String(row._id), sickId: String(sick._id), coverId: String(cover._id) };
  }

  it('hands the rest of the period to another promoter from today, same store and place', async () => {
    const { pm, id, coverId } = await absent();
    const res = await replace(pm, id, { promoterId: coverId });
    expect(res.status).toBe(200);
    expect(res.body.replaced).toMatchObject({ id, status: 'ended', startsAt: day(-2), endsAt: day(-1) });
    expect(res.body.replacement).toMatchObject({ status: 'active', startsAt: day(0), endsAt: day(3), ...store });
    expect(res.body.replacement.promoter.id).toBe(coverId);

    // Exactly one current assignment for the rest of the period.
    const current = (await myTeam(pm)).body.filter((m: { status: string }) => m.status === 'active' || m.status === 'planned');
    expect(current.map((m: { promoter: { id: string } }) => m.promoter.id)).toEqual([coverId]);
    expect((await replace(pm, id, { promoterId: coverId })).status).toBe(409); // already over
  });

  it('from a later day, the original promoter keeps working until the day before', async () => {
    const { pm, id, coverId } = await absent();
    const res = await replace(pm, id, { promoterId: coverId, from: day(2) });
    expect(res.status).toBe(200);
    expect(res.body.replaced).toMatchObject({ status: 'active', endsAt: day(1) });
    expect(res.body.replacement).toMatchObject({ status: 'planned', startsAt: day(2), endsAt: day(3) });
  });

  it('cancels the original when the replacement starts on its first day', async () => {
    const { pm, coverId, sickId } = await absent();
    const planned = (await assign(pm, { promoterId: sickId, startsAt: day(5), endsAt: day(7), storeName: 'MG Maxi', location: { lat: 36.8708, lng: 10.3085 } })).body;
    const res = await replace(pm, planned.id, { promoterId: coverId });
    expect(res.status).toBe(200);
    expect(res.body.replaced.status).toBe('cancelled');
    expect(res.body.replacement).toMatchObject({ startsAt: day(5), endsAt: day(7), storeName: 'MG Maxi' });
  });

  it('refuses a busy promoter and changes nothing', async () => {
    const { pm, id, coverId } = await absent();
    expect((await assign(pm, { promoterId: coverId, startsAt: day(2), endsAt: day(2) })).status).toBe(201);
    const before = await TeamAssignment.findById(id).lean();
    const res = await replace(pm, id, { promoterId: coverId });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ASSIGNMENT_CONFLICT');
    expect(await TeamAssignment.findById(id).lean()).toEqual(before);
    expect(await TeamAssignment.countDocuments()).toBe(2);
  });

  it('refuses bad days, the same promoter, unknown promoters and smuggled fields', async () => {
    const { pm, id, coverId, sickId } = await absent();
    expect((await replace(pm, id, { promoterId: coverId, from: day(-1) })).status).toBe(400); // in the past
    expect((await replace(pm, id, { promoterId: coverId, from: day(4) })).status).toBe(400); // after the last day
    expect((await replace(pm, id, { promoterId: sickId })).status).toBe(400);
    expect((await replace(pm, id, { promoterId: coverId, endsAt: day(9) })).status).toBe(400);
    expect((await replace(pm, 'nope', { promoterId: coverId })).status).toBe(400);
    const notPromoter = await makeUser(Role.COMPANY, { email: 'company@test.dev' });
    expect((await replace(pm, id, { promoterId: String(notPromoter._id) })).status).toBe(404);
    expect(await TeamAssignment.countDocuments()).toBe(1);
  });
});

describe('teams: stands on the store plan', () => {
  const store = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 } };

  it('places a stand for every current promoter on it, and only on it', async () => {
    const { pm, spId } = await team();
    const otherId = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp2@test.dev', hired: true }))._id);
    const thirdId = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp3@test.dev', hired: true }))._id);
    const a = (await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(3), ...store, place: 'Aisle 7' })).body;
    const b = (await assign(pm, { promoterId: otherId, startsAt: day(4), endsAt: day(6), ...store, place: 'aisle 7' })).body; // same stand, other spelling
    const c = (await assign(pm, { promoterId: thirdId, startsAt: day(0), endsAt: day(3), ...store, place: 'Entrance' })).body;

    const res = await setSpot(pm, a.id, { spot: { x: 0.25, y: 0.8 } });
    expect(res.status).toBe(200);
    expect(res.body.map((m: { id: string }) => m.id).sort()).toEqual([a.id, b.id].sort());
    const list: { id: string; floorSpot: unknown }[] = (await myTeam(pm)).body;
    const spotOf = (id: string) => list.find((m) => m.id === id)!.floorSpot;
    expect(spotOf(a.id)).toEqual({ x: 0.25, y: 0.8 });
    expect(spotOf(b.id)).toEqual({ x: 0.25, y: 0.8 });
    expect(spotOf(c.id)).toBeNull();

    // A newcomer on that stand stands there too; a replacement keeps the spot.
    const fourthId = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp4@test.dev', hired: true }))._id);
    const d = (await assign(pm, { promoterId: fourthId, startsAt: day(7), endsAt: day(8), ...store, place: 'Aisle 7' })).body;
    expect(d.floorSpot).toEqual({ x: 0.25, y: 0.8 });
    const fifthId = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp5@test.dev', hired: true }))._id);
    expect((await replace(pm, a.id, { promoterId: fifthId, from: day(1) })).body.replacement.floorSpot).toEqual({ x: 0.25, y: 0.8 });

    // null: back to placing it from its name.
    const reset = await setSpot(pm, b.id, { spot: null });
    expect(reset.status).toBe(200);
    expect(reset.body.every((m: { floorSpot: unknown }) => m.floorSpot === null)).toBe(true);
  });

  it('refuses bad spots, smuggled fields, finished assignments and assignments without a store', async () => {
    const { pm, spId } = await team();
    const row = (await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(2), ...store, place: 'Aisle 2' })).body;
    expect((await setSpot(pm, row.id, { spot: { x: 1.2, y: 0.5 } })).status).toBe(400);
    expect((await setSpot(pm, row.id, { spot: { x: 0.5 } })).status).toBe(400);
    expect((await setSpot(pm, row.id, {})).status).toBe(400);
    expect((await setSpot(pm, row.id, { spot: { x: 0.5, y: 0.5 }, projectManagerId: spId })).status).toBe(400);
    expect((await setSpot(pm, 'nope', { spot: null })).status).toBe(400);

    await TeamAssignment.updateOne({ _id: row.id }, { $set: { startsAt: addDays(today(), -5), endsAt: addDays(today(), -1) } });
    expect((await setSpot(pm, row.id, { spot: { x: 0.5, y: 0.5 } })).status).toBe(409); // finished

    const otherId = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp2@test.dev', hired: true }))._id);
    const noStore = (await assign(pm, { promoterId: otherId, startsAt: day(1), endsAt: day(2), place: 'Aisle 2' })).body;
    expect((await setSpot(pm, noStore.id, { spot: { x: 0.5, y: 0.5 } })).status).toBe(409);
  });

  it("never moves another PM's stand at the same store", async () => {
    const { pm, spId } = await team();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true })).email);
    const theirSp = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp2@test.dev', hired: true }))._id);
    const mine = (await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(2), ...store, place: 'Aisle 7' })).body;
    const theirs = (await assign(other, { promoterId: theirSp, startsAt: day(0), endsAt: day(2), ...store, place: 'Aisle 7' })).body;
    expect((await setSpot(pm, mine.id, { spot: { x: 0.1, y: 0.1 } })).body).toHaveLength(1);
    expect((await myTeam(other)).body.find((m: { id: string }) => m.id === theirs.id).floorSpot).toBeNull();
  });
});

describe('teams: store inspections', () => {
  const store = { storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 } };

  it("saves today's checks of a store with who worked on each stand, and updates them the same day", async () => {
    const { pm, spId } = await team();
    await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(3), ...store, place: 'Aisle 7' });
    const res = await inspect(pm, {
      ...store,
      stands: [
        { place: 'aisle 7', checks: { ...allOk, stock: 'issue' }, note: 'Shelf half empty' },
        { place: 'Entrance', checks: { stand: 'ok', stock: null, signage: null, promoter: 'issue' } },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ day: day(0), storeName: store.storeName, issues: 2 });
    expect(res.body.stands[0]).toMatchObject({ place: 'aisle 7', note: 'Shelf half empty', promoters: [{ id: spId, name: Role.SALES_PROMOTER }] });
    expect(res.body.stands[1].promoters).toEqual([]); // nobody on the entrance stand today
    expect(JSON.stringify(res.body)).not.toMatch(/phone|email|passwordHash/);

    // Again the same day: one inspection, updated.
    const again = await inspect(pm, { ...store, stands: [{ place: 'Aisle 7', checks: allOk }] });
    expect(again.body.id).toBe(res.body.id);
    expect(again.body.issues).toBe(0);
    const list = await inspections(pm);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
  });

  it("refuses a store that is not the caller's, bad checks and smuggled fields", async () => {
    const { pm, spId } = await team();
    await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(3), ...store, place: 'Aisle 7' });
    const ok = { ...store, stands: [{ place: 'Aisle 7', checks: allOk }] };
    expect((await inspect(pm, { ...ok, storeName: 'Somewhere else' })).status).toBe(404);
    expect((await inspect(pm, { ...ok, stands: [{ place: 'Aisle 7', checks: { ...allOk, stock: 'maybe' } }] })).status).toBe(400);
    expect((await inspect(pm, { ...ok, stands: [{ place: 'Aisle 7', checks: { stand: 'ok' } }] })).status).toBe(400);
    expect((await inspect(pm, { ...ok, stands: [{ place: 'Aisle 7', checks: allOk, note: 'x'.repeat(281) }] })).status).toBe(400);
    expect((await inspect(pm, { ...ok, stands: [] })).status).toBe(400);
    expect((await inspect(pm, { ...ok, projectManagerId: spId })).status).toBe(400);
    expect((await inspect(pm, { ...ok, stands: [{ place: 'Aisle 7', checks: allOk, promoterIds: [spId] }] })).status).toBe(400);
  });

  it("never shows or touches another PM's inspections, even at the same store", async () => {
    const { pm, spId } = await team();
    const other = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true })).email);
    const theirSp = String((await makeUser(Role.SALES_PROMOTER, { email: 'sp2@test.dev', hired: true }))._id);
    await assign(pm, { promoterId: spId, startsAt: day(0), endsAt: day(2), ...store, place: 'Aisle 7' });
    await assign(other, { promoterId: theirSp, startsAt: day(0), endsAt: day(2), ...store, place: 'Aisle 7' });
    const mine = (await inspect(pm, { ...store, stands: [{ place: 'Aisle 7', checks: allOk }] })).body;
    const theirs = (await inspect(other, { ...store, stands: [{ place: 'Aisle 7', checks: { ...allOk, promoter: 'issue' } }] })).body;
    expect(theirs.id).not.toBe(mine.id);
    expect(theirs.stands[0].promoters.map((p: { id: string }) => p.id)).toEqual([theirSp]);
    expect((await inspections(pm)).body.map((i: { id: string }) => i.id)).toEqual([mine.id]);
    expect((await inspections(other)).body.map((i: { id: string }) => i.id)).toEqual([theirs.id]);
  });
});

describe('teams: available promoters', () => {
  it('lists active promoters with minimal fields and hides busy ones', async () => {
    const { pm, spId } = await team();
    // A promoter without hiredAt (signed up before direct access) is listed too.
    const free = await makeUser(Role.SALES_PROMOTER, { email: 'free@test.dev' });

    const all = await available(pm);
    expect(all.status).toBe(200);
    expect(all.body.map((p: { id: string }) => p.id).sort()).toEqual([spId, String(free._id)].sort());
    expect(Object.keys(all.body[0]).sort()).toEqual(['id', 'name', 'skills']);

    await assign(pm, { promoterId: spId, startsAt: day(1), endsAt: day(3) });
    const during = await available(pm, `?from=${day(3)}&to=${day(6)}`);
    expect(during.body.map((p: { id: string }) => p.id)).toEqual([String(free._id)]);
    expect((await available(pm, `?from=${day(4)}&to=${day(6)}`)).body).toHaveLength(2);
  });

  it('needs both ends of a period', async () => {
    const { pm } = await team();
    expect((await available(pm, `?from=${day(1)}`)).status).toBe(400);
    expect((await available(pm, `?from=${day(3)}&to=${day(1)}`)).status).toBe(400);
  });
});

describe('teams: evaluations', () => {
  /** An assignment of the PM's promoter from `from` to `to` days from today (negative = in the past). */
  async function assignment(pmEmail: string, spId: string, from: number, to: number) {
    const pmUser = (await User.findOne({ email: pmEmail }).lean())!;
    const row = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: spId, startsAt: addDays(today(), from), endsAt: addDays(today(), to), createdBy: pmUser._id });
    return String(row._id);
  }

  it("lets the PM evaluate a finished assignment once, updating the promoter's stats", async () => {
    const { pm, spId } = await team();
    const id = await assignment(email(Role.PROJECT_MANAGER), spId, -3, -1);
    const res = await evaluate(pm, id, { ...goodDay, hours: 24, comment: 'Très bon stand' });
    expect(res.status).toBe(201);
    expect(res.body.promoter).toMatchObject({ id: spId, careerLevel: 'BEGINNER', stats: { missions: 1, hours: 24, ratingAvg: 4, ratingCount: 1 } });
    expect((await ProfessionalProfile.findOne({ userId: spId }).lean())!.stats.missions).toBe(1);
    expect((await evaluate(pm, id, goodDay)).body.code).toBe('ALREADY_EVALUATED');
    const listed = (await myTeam(pm)).body.find((m: { id: string }) => m.id === id);
    expect(listed.evaluation).toEqual({ rating: 4, attended: true });
  });

  it('refuses an assignment that is not over, someone else\'s, other roles and bad input', async () => {
    const { pm, spId } = await team();
    const running = await assignment(email(Role.PROJECT_MANAGER), spId, -1, 2);
    expect((await evaluate(pm, running, goodDay)).body.code).toBe('NOT_OVER');

    const other = await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true });
    const theirs = await assignment(other.email, spId, -5, -4);
    expect((await evaluate(pm, theirs, goodDay)).status).toBe(404);

    const finished = await assignment(email(Role.PROJECT_MANAGER), spId, -9, -8);
    for (const bad of [{ ...goodDay, rating: 6 }, { ...goodDay, rating: 0 }, { ...goodDay, incidents: -1 }, { ...goodDay, extra: 1 }]) {
      expect((await evaluate(pm, finished, bad)).status).toBe(400);
    }
    const sp = await loginAs(email(Role.SALES_PROMOTER));
    expect((await evaluate(sp, finished, goodDay)).status).toBe(403);
  });

  it('counts a no-show for the rating but not as a mission, and moves the promoter to Confirmed after 5 good missions', async () => {
    const { pm, spId } = await team();
    const noShow = await assignment(email(Role.PROJECT_MANAGER), spId, -30, -30);
    const r = await evaluate(pm, noShow, { rating: 1, attended: false, onTime: true, incidents: 0, hours: 8 });
    expect(r.body).toMatchObject({ onTime: false, hours: 0, promoter: { stats: { missions: 0, hours: 0, ratingCount: 1 } } });

    let level = 'BEGINNER';
    for (let i = 0; i < 5; i++) {
      const id = await assignment(email(Role.PROJECT_MANAGER), spId, -20 + i * 2, -19 + i * 2);
      level = (await evaluate(pm, id, { ...goodDay, rating: 5 })).body.promoter.careerLevel;
    }
    expect(level).toBe('CONFIRMED');
    expect((await ProfessionalProfile.findOne({ userId: spId }).lean())!.careerLevel).toBe('CONFIRMED');
  });
});

describe('teams: notifications to the promoter', () => {
  const notifications = (c: Client) => c.call(notificationsRoute, 'GET', '/api/notifications');
  async function assignment(spId: string, from: number, to: number, extra: Record<string, unknown> = {}) {
    const pmUser = (await User.findOne({ email: email(Role.PROJECT_MANAGER) }).lean())!;
    const row = await TeamAssignment.create({ projectManagerId: pmUser._id, promoterId: spId, startsAt: addDays(today(), from), endsAt: addDays(today(), to), storeName: 'MG Maxi', createdBy: pmUser._id, ...extra });
    return String(row._id);
  }

  it('reminds the promoter of a mission starting tomorrow, once, and not of later or cancelled ones', async () => {
    const { spId } = await team();
    await assignment(spId, 1, 2);
    await assignment(spId, 3, 4);
    await assignment(spId, 1, 1, { cancelledAt: new Date() });
    const sp = await loginAs(email(Role.SALES_PROMOTER));
    for (let i = 0; i < 2; i++) {
      const list = await notifications(sp);
      expect(list.status).toBe(200);
      const reminders = list.body.items.filter((n: { type: string }) => n.type === 'MISSION_REMINDER');
      expect(reminders).toHaveLength(1);
      expect(reminders[0]).toMatchObject({ title: 'Rappel : votre mission commence demain', link: '/app/missions', read: false });
      expect(reminders[0].message).toContain('MG Maxi');
    }
  });

  it('tells the promoter when a project manager evaluated them, with their new level', async () => {
    const { pm, spId } = await team();
    for (let i = 0; i < 5; i++) await evaluate(pm, await assignment(spId, -20 + i * 2, -19 + i * 2), { ...goodDay, rating: 5 });
    const sp = await loginAs(email(Role.SALES_PROMOTER));
    const items = (await notifications(sp)).body.items.filter((n: { type: string }) => n.type === 'EVALUATION_RECEIVED');
    expect(items).toHaveLength(5);
    expect(items[0]).toMatchObject({ title: 'Nouvelle évaluation : 5/5', link: '/app/profil' });
    expect(items.some((n: { message: string }) => n.message.includes('Votre niveau passe de Débutant à Confirmé'))).toBe(true);
  });
});

describe('teams: edit an assignment without the map', () => {
  it('changes the last day, the hours and the stand; refuses a bad shift', async () => {
    const { pm, spId } = await team();
    const a = await assign(pm, { promoterId: spId, startsAt: day(1), endsAt: day(3), storeName: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 }, place: 'Aisle 7' });
    const r = await update(pm, a.body.id, { endsAt: day(4), shift: { from: '10:00', to: '18:00' }, place: 'Entrance' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ endsAt: day(4), shift: { from: '10:00', to: '18:00' }, place: 'Entrance' });
    expect((await update(pm, a.body.id, { shift: { from: '18:00', to: '10:00' } })).status).toBe(400);
  });
});
