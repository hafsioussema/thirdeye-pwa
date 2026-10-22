import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as conditionRoute } from '@/app/api/logistics/assets/[code]/condition/route';
import { GET as passportRoute } from '@/app/api/logistics/assets/[code]/route';
import { POST as movesRoute } from '@/app/api/logistics/assets/moves/route';
import { GET as listAssetsRoute, POST as createAssetsRoute } from '@/app/api/logistics/assets/route';
import { PATCH as updatePlaceRoute } from '@/app/api/logistics/places/[id]/route';
import { GET as listPlacesRoute, POST as createPlaceRoute } from '@/app/api/logistics/places/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { Asset } from '@/models/Asset';
import { AssetEvent } from '@/models/AssetEvent';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

const places = (c: Client) => c.call(listPlacesRoute, 'GET', '/api/logistics/places');
const addPlace = (c: Client, body: Record<string, unknown>) => c.call(createPlaceRoute, 'POST', '/api/logistics/places', { body });
const editPlace = (c: Client, id: string, body: Record<string, unknown>) => c.call(updatePlaceRoute, 'PATCH', `/api/logistics/places/${id}`, { params: { id }, body });
const assets = (c: Client, qs = '') => c.call(listAssetsRoute, 'GET', `/api/logistics/assets${qs}`);
const addAssets = (c: Client, body: Record<string, unknown>) => c.call(createAssetsRoute, 'POST', '/api/logistics/assets', { body });
const passport = (c: Client, code: string) => c.call(passportRoute, 'GET', `/api/logistics/assets/${code}`, { params: { code } });
const move = (c: Client, body: Record<string, unknown>) => c.call(movesRoute, 'POST', '/api/logistics/assets/moves', { body });
const condition = (c: Client, code: string, body: Record<string, unknown>) =>
  c.call(conditionRoute, 'POST', `/api/logistics/assets/${code}/condition`, { params: { code }, body });

const brand = async (email = 'company@test.dev') => loginAs((await makeUser(Role.COMPANY, { email })).email);

/** A brand with a depot, a site and 3 roll-ups in the depot. */
async function stocked(c?: Client) {
  const b = c ?? (await brand());
  const depot = (await addPlace(b, { kind: 'depot', name: 'Dépôt Ben Arous', city: 'Ben Arous' })).body;
  const site = (await addPlace(b, { kind: 'site', name: 'Hypermarché Nord, allée 7', city: 'Tunis' })).body;
  const made = await addAssets(b, { name: 'Roll-up Été', category: 'rollup', quantity: 3, placeId: depot.id, valueCents: 25000 });
  expect(made.status).toBe(201);
  return { b, depot, site, codes: made.body.map((a: { code: string }) => a.code) as string[] };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), LogisticsPlace.init(), Asset.init(), AssetEvent.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), LogisticsPlace.deleteMany({}), Asset.deleteMany({}), AssetEvent.deleteMany({})]);
});

describe('logistics: access', () => {
  it('only a brand can use the logistics routes', async () => {
    const id = String(new mongoose.Types.ObjectId());
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true })).email);
      for (const res of [
        await places(c),
        await addPlace(c, { kind: 'depot', name: 'x' }),
        await editPlace(c, id, { name: 'x' }),
        await assets(c),
        await addAssets(c, { name: 'x', category: 'other', quantity: 1, placeId: id }),
        await passport(c, 'K7QX3M'),
        await move(c, { codes: ['K7QX3M'], to: { status: 'lost' } }),
        await condition(c, 'K7QX3M', { condition: 'worn' }),
      ]) expect(res.status).toBe(403);
    }
  });

  it('blocks a brand that must still change its temporary password', async () => {
    const c = await loginAs((await makeUser(Role.COMPANY, { mustChangePassword: true })).email);
    const res = await assets(c);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it("a brand never sees or moves another brand's equipment", async () => {
    const { codes, depot } = await stocked();
    const other = await brand('other@test.dev');
    const otherSite = (await addPlace(other, { kind: 'site', name: 'Mine' })).body;
    expect((await assets(other)).body).toEqual([]);
    expect((await places(other)).body.map((p: { id: string }) => p.id)).toEqual([otherSite.id]);
    expect((await passport(other, codes[0])).status).toBe(404);
    expect((await condition(other, codes[0], { condition: 'damaged' })).status).toBe(404);
    expect((await editPlace(other, depot.id, { name: 'Taken' })).status).toBe(404);
    // Same answer as a code that does not exist: nothing tells the two apart.
    const res = await move(other, { codes: [codes[0], 'ZZZZZZ'], to: { status: 'site', placeId: otherSite.id } });
    expect(res.body).toEqual({ moved: [], notFound: [codes[0], 'ZZZZZZ'] });
    // Nor can a brand send its own pieces to someone else's place.
    const mine = await brand('third@test.dev');
    const { codes: mineCodes } = await stocked(mine);
    expect((await move(mine, { codes: mineCodes, to: { status: 'site', placeId: otherSite.id } })).status).toBe(400);
  });
});

describe('logistics: equipment passport', () => {
  it('creates pieces with unique codes in a depot, with a "created" line', async () => {
    const { b, codes, depot } = await stocked();
    expect(new Set(codes).size).toBe(3);
    for (const code of codes) expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    const p = await passport(b, codes[0].toLowerCase()); // labels typed by hand in lower case still work
    expect(p.status).toBe(200);
    expect(p.body.asset).toMatchObject({ status: 'depot', condition: 'good', place: { id: depot.id, kind: 'depot' }, valueCents: 25000 });
    expect(p.body.events).toMatchObject([{ type: 'created', to: { status: 'depot', place: { id: depot.id } }, by: Role.COMPANY }]);
    expect((await places(b)).body.find((x: { id: string }) => x.id === depot.id).assets).toBe(3);
  });

  it('moves a scan session to a site, records where and who, and keeps the history in order', async () => {
    const { b, codes, site } = await stocked();
    const res = await move(b, { codes: [codes[0], codes[1], codes[1]], to: { status: 'site', placeId: site.id }, gps: { lat: 36.8, lng: 10.18, accuracy: 12 } });
    expect(res.status).toBe(200);
    expect(res.body.notFound).toEqual([]);
    expect(res.body.moved.map((a: { code: string }) => a.code)).toEqual([codes[0], codes[1]]); // duplicates in a scan count once
    expect((await assets(b, '?status=site')).body).toHaveLength(2);
    expect((await assets(b, `?placeId=${site.id}`)).body).toHaveLength(2);

    expect((await move(b, { codes: [codes[0]], to: { status: 'maintenance' }, note: 'Pied cassé' })).status).toBe(200);
    expect((await condition(b, codes[0], { condition: 'damaged', note: 'Pied cassé' })).body.condition).toBe('damaged');

    const p = (await passport(b, codes[0])).body;
    expect(p.asset).toMatchObject({ status: 'maintenance', place: null, condition: 'damaged' });
    expect(p.events.map((e: { type: string }) => e.type)).toEqual(['condition', 'moved', 'moved', 'created']);
    expect(p.events[2]).toMatchObject({ from: { status: 'depot' }, to: { status: 'site', place: { id: site.id } }, gps: { lat: 36.8, lng: 10.18, accuracy: 12 } });
  });

  it('checks destinations: a site for "site", a depot for "depot", no place for "lost"', async () => {
    const { b, codes, depot, site } = await stocked();
    expect((await move(b, { codes, to: { status: 'site' } })).status).toBe(400);
    expect((await move(b, { codes, to: { status: 'site', placeId: depot.id } })).status).toBe(400);
    expect((await move(b, { codes, to: { status: 'depot', placeId: site.id } })).status).toBe(400);
    expect((await move(b, { codes, to: { status: 'lost', placeId: site.id } })).status).toBe(400);
    expect((await move(b, { codes, to: { status: 'transit', placeId: site.id } })).status).toBe(200); // on its way there
    expect((await addAssets(b, { name: 'Totem', category: 'totem', quantity: 1, placeId: site.id })).status).toBe(400); // new pieces start in a depot
  });

  it('refuses to archive a place that still holds equipment', async () => {
    const { b, depot, site } = await stocked();
    const res = await editPlace(b, depot.id, { archived: true });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PLACE_NOT_EMPTY');
    expect((await editPlace(b, site.id, { archived: true })).body.archived).toBe(true);
    expect((await places(b)).body.map((p: { id: string }) => p.id)).toEqual([depot.id]);
  });

  it('rejects bad input', async () => {
    const { b, depot, codes } = await stocked();
    expect((await addAssets(b, { name: 'x', category: 'rocket', quantity: 1, placeId: depot.id })).status).toBe(400);
    expect((await addAssets(b, { name: 'x', category: 'other', quantity: 51, placeId: depot.id })).status).toBe(400);
    expect((await addAssets(b, { name: 'x', category: 'other', quantity: 1, placeId: depot.id, companyId: depot.id })).status).toBe(400);
    expect((await addPlace(b, { kind: 'warehouse', name: 'x' })).status).toBe(400);
    expect((await move(b, { codes: [], to: { status: 'lost' } })).status).toBe(400);
    expect((await move(b, { codes: ['K7QX0M'], to: { status: 'lost' } })).status).toBe(400); // 0 never appears in a code
    expect((await condition(b, codes[0], { condition: 'broken' })).status).toBe(400);
    expect((await passport(b, 'nope')).status).toBe(400);
  });
});
