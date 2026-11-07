import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as assignRoute } from '@/app/api/teams/assignments/route';
import { PATCH as updateRoute } from '@/app/api/teams/assignments/[id]/route';
import { GET as availableRoute } from '@/app/api/teams/available-promoters/route';
import { GET as busyRoute } from '@/app/api/teams/busy-promoters/route';
import { GET as listRoute, POST as addRoute } from '@/app/api/teams/unavailability/route';
import { DELETE as removeRoute } from '@/app/api/teams/unavailability/[id]/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamUnavailability } from '@/models/TeamUnavailability';
import { Notification } from '@/models/Notification';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (n: number) => dayString(addDays(toDay(storeToday()), n));

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const add = (c: Client, body: Record<string, unknown>) => c.call(addRoute, 'POST', '/api/teams/unavailability', { body });
const list = (c: Client) => c.call(listRoute, 'GET', '/api/teams/unavailability');
const remove = (c: Client, id: string) => c.call(removeRoute, 'DELETE', `/api/teams/unavailability/${id}`, { params: { id } });
const assign = (c: Client, body: Record<string, unknown>) => c.call(assignRoute, 'POST', '/api/teams/assignments', { body });

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), TeamAssignment.init(), TeamUnavailability.init(), Notification.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, TeamAssignment, TeamUnavailability, Notification].map((m) => (m as typeof User).deleteMany({})));
});

describe("days a promoter can't work", () => {
  it('only a promoter says it, for themselves', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.PROJECT_MANAGER]) {
      const c = await loginAs((await makeUser(role, { hired: true, email: `${role}@off.dev` })).email);
      expect((await list(c)).status).toBe(403);
      expect((await add(c, { startsAt: day(1), endsAt: day(2) })).status).toBe(403);
      expect((await remove(c, '0'.repeat(24))).status).toBe(403);
    }
  });

  it('keeps the promoter out of free lists and missions on those days, managers see the dates only', async () => {
    const pm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { hired: true })).email);
    const spUser = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp1@test.dev' });
    const sp = await loginAs(spUser.email);
    const other = await loginAs((await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp2@test.dev' })).email);
    const spId = String(spUser._id);

    expect((await add(sp, { startsAt: day(-1), endsAt: day(2) })).status).toBe(400); // not in the past
    expect((await add(sp, { startsAt: day(3), endsAt: day(2) })).status).toBe(400);
    expect((await add(sp, { startsAt: day(1), endsAt: day(200) })).status).toBe(400); // 92 days at most
    expect((await add(sp, { startsAt: day(3), endsAt: day(4), promoterId: spId })).status).toBe(400); // smuggled field
    const off = await add(sp, { startsAt: day(3), endsAt: day(4), note: 'Exams' });
    expect(off.status).toBe(201);
    expect(off.body).toMatchObject({ startsAt: day(3), endsAt: day(4), note: 'Exams' });
    expect((await add(sp, { startsAt: day(4), endsAt: day(6) })).body.code).toBe('OVERLAP');
    expect((await list(sp)).body).toHaveLength(1);
    expect((await list(other)).body).toEqual([]);

    // Not free on those days, named with the dates (and no note) when the manager picks them.
    const free = await pm.call(availableRoute, 'GET', `/api/teams/available-promoters?from=${day(2)}&to=${day(3)}`);
    expect(free.body.map((p: { id: string }) => p.id)).not.toContain(spId);
    const busy = await pm.call(busyRoute, 'GET', `/api/teams/busy-promoters?from=${day(2)}&to=${day(3)}`);
    const named = busy.body.find((p: { id: string }) => p.id === spId);
    expect(named).toMatchObject({ busy: [], unavailable: [{ startsAt: day(3), endsAt: day(4) }] });
    expect(JSON.stringify(busy.body)).not.toContain('Exams');
    expect((await assign(pm, { promoterId: spId, startsAt: day(2), endsAt: day(3) })).body.code).toBe('PROMOTER_UNAVAILABLE');

    // Before those days it works, but stretching the mission onto them does not.
    const a = await assign(pm, { promoterId: spId, startsAt: day(1), endsAt: day(2) });
    expect(a.status).toBe(201);
    expect((await pm.call(updateRoute, 'PATCH', `/api/teams/assignments/${a.body.id}`, { params: { id: a.body.id }, body: { endsAt: day(3) } })).body.code).toBe('PROMOTER_UNAVAILABLE');
    // And the promoter cannot say it over a day of their mission: "I can't come" is for that.
    expect((await add(sp, { startsAt: day(2), endsAt: day(2) })).body.code).toBe('HAS_MISSION');

    // Taken back (only by them), the manager can plan them again.
    expect((await remove(other, off.body.id)).status).toBe(404);
    expect((await remove(sp, off.body.id)).status).toBe(200);
    expect((await pm.call(updateRoute, 'PATCH', `/api/teams/assignments/${a.body.id}`, { params: { id: a.body.id }, body: { endsAt: day(3) } })).status).toBe(200);
  });
});
