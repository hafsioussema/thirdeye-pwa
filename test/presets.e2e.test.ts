import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { DELETE as deleteRoute } from '@/app/api/campaigns/presets/[id]/route';
import { GET as listRoute, POST as createRoute } from '@/app/api/campaigns/presets/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { CampaignPreset } from '@/models/CampaignPreset';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

const list = (c: Client) => c.call(listRoute, 'GET', '/api/campaigns/presets');
const create = (c: Client, body: unknown) => c.call(createRoute, 'POST', '/api/campaigns/presets', { body });
const remove = (c: Client, id: string) => c.call(deleteRoute, 'DELETE', `/api/campaigns/presets/${id}`, { params: { id } });

async function brand(email = 'company@test.dev') {
  const u = await makeUser(Role.COMPANY, { email, hired: true });
  return loginAs(u.email);
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), CampaignPreset.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), CampaignPreset.deleteMany({})]);
});

describe('campaign presets: access', () => {
  it('other roles and unhired staff are refused', async () => {
    const owner = await brand();
    const { body } = await create(owner, { kind: 'objective', label: 'Écouler le stock' });
    const users = [
      ...[Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER].map((r) => makeUser(r, { hired: true })),
      makeUser(Role.PROJECT_MANAGER, { email: 'pm-applicant@test.dev' }),
      makeUser(Role.SALES_PROMOTER, { email: 'sp-applicant@test.dev' }),
    ];
    for (const u of await Promise.all(users)) {
      const c = await loginAs(u.email);
      expect((await list(c)).status).toBe(403);
      expect((await create(c, { kind: 'objective', label: 'Test' })).status).toBe(403);
      expect((await remove(c, body.id)).status).toBe(403);
    }
  });

  it("a brand never sees nor deletes another brand's list", async () => {
    const owner = await brand();
    const { body } = await create(owner, { kind: 'mission', label: 'Atelier cuisine', baseType: 'animation' });
    const other = await brand('other@test.dev');
    expect((await list(other)).body).toEqual({ objectives: [], missions: [] });
    expect((await remove(other, body.id)).status).toBe(404);
    expect((await list(owner)).body.missions).toHaveLength(1);
  });
});

describe('campaign presets: lifecycle', () => {
  it('adds objectives and missions, once per wording, and removes them', async () => {
    const c = await brand();
    const obj = await create(c, { kind: 'objective', label: '  Écouler   le stock ' });
    expect(obj.status).toBe(201);
    expect(obj.body).toMatchObject({ kind: 'objective', label: 'Écouler le stock', baseType: null });

    const again = await create(c, { kind: 'objective', label: 'écouler le STOCK' }); // same wording: the same entry
    expect(again.body.id).toBe(obj.body.id);

    const mission = await create(c, { kind: 'mission', label: 'Atelier cuisine', baseType: 'animation' });
    expect(mission.body).toMatchObject({ kind: 'mission', label: 'Atelier cuisine', baseType: 'animation' });

    const all = await list(c);
    expect(all.body.objectives.map((p: { label: string }) => p.label)).toEqual(['écouler le STOCK']);
    expect(all.body.missions.map((p: { label: string }) => p.label)).toEqual(['Atelier cuisine']);

    expect((await remove(c, mission.body.id)).status).toBe(204);
    expect((await list(c)).body.missions).toEqual([]);
  });

  it('a mission needs its closest standard type, an objective has none', async () => {
    const c = await brand();
    expect((await create(c, { kind: 'mission', label: 'Atelier cuisine' })).status).toBe(400);
    expect((await create(c, { kind: 'objective', label: 'Stock', baseType: 'animation' })).status).toBe(400);
    expect((await create(c, { kind: 'mission', label: 'X', baseType: 'animation' })).status).toBe(400); // too short
  });
});
