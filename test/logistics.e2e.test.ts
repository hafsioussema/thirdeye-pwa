import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as conditionRoute } from '@/app/api/logistics/assets/[code]/condition/route';
import { POST as retireRoute } from '@/app/api/logistics/assets/[code]/retire/route';
import { GET as passportRoute, PATCH as editAssetRoute } from '@/app/api/logistics/assets/[code]/route';
import { POST as undoRoute } from '@/app/api/logistics/assets/moves/[batchId]/undo/route';
import { GET as reverseRoute } from '@/app/api/logistics/geocode/reverse/route';
import { GET as geocodeRoute } from '@/app/api/logistics/geocode/route';
import { POST as movesRoute } from '@/app/api/logistics/assets/moves/route';
import { GET as listAssetsRoute, POST as createAssetsRoute } from '@/app/api/logistics/assets/route';
import { PATCH as updatePlaceRoute } from '@/app/api/logistics/places/[id]/route';
import { GET as listPlacesRoute, POST as createPlaceRoute } from '@/app/api/logistics/places/route';
import { GET as snapshotRoute } from '@/app/api/logistics/snapshot/route';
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

const editAsset = (c: Client, code: string, body: Record<string, unknown>) => c.call(editAssetRoute, 'PATCH', `/api/logistics/assets/${code}`, { params: { code }, body });
const retire = (c: Client, code: string, body: Record<string, unknown> = {}) => c.call(retireRoute, 'POST', `/api/logistics/assets/${code}/retire`, { params: { code }, body });
const undo = (c: Client, batchId: string) => c.call(undoRoute, 'POST', `/api/logistics/assets/moves/${batchId}/undo`, { params: { batchId } });
const snapshot = (c: Client) => c.call(snapshotRoute, 'GET', '/api/logistics/snapshot');
const geocode = (c: Client, qs: string) => c.call(geocodeRoute, 'GET', `/api/logistics/geocode${qs}`);
const reverse = (c: Client, qs: string) => c.call(reverseRoute, 'GET', `/api/logistics/geocode/reverse${qs}`);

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
        await editAsset(c, 'K7QX3M', { name: 'x' }),
        await retire(c, 'K7QX3M'),
        await undo(c, '3f1c9a52-7d4e-4b8a-9c2d-5e6f7a8b9c0d'),
        await geocode(c, '?q=Tunis'),
        await reverse(c, '?lat=36.8&lng=10.18'),
        await snapshot(c),
      ]) expect(res.status).toBe(403);
    }
  });

  it('keeps unhired field staff out of the offline copy', async () => {
    for (const role of [Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { email: `${role}@unhired.dev` })).email);
      expect((await snapshot(c)).status).toBe(403);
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
    const copy = (await snapshot(other)).body;
    expect(copy.assets).toEqual([]);
    expect(copy.places.map((p: { id: string }) => p.id)).toEqual([otherSite.id]);
    expect(copy.history).toEqual({});
    // Same answer as a code that does not exist: nothing tells the two apart.
    const res = await move(other, { codes: [codes[0], 'ZZZZZZ'], to: { status: 'site', placeId: otherSite.id } });
    expect(res.body).toMatchObject({ moved: [], notFound: [codes[0], 'ZZZZZZ'], retired: [] });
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

  it('sorts the list by name, code or value, and filters by place', async () => {
    const { b, depot, site, codes } = await stocked();
    await addAssets(b, { name: 'Borne tactile', category: 'kiosk', quantity: 1, placeId: depot.id, valueCents: 240000 });
    await move(b, { codes: [codes[0]], to: { status: 'site', placeId: site.id } });
    expect((await assets(b, '?sort=name')).body.map((a: { name: string }) => a.name)).toEqual(['Borne tactile', 'Roll-up Été', 'Roll-up Été', 'Roll-up Été']);
    expect((await assets(b, '?sort=value')).body[0].name).toBe('Borne tactile');
    expect((await assets(b, `?placeId=${site.id}`)).body.map((a: { code: string }) => a.code)).toEqual([codes[0]]);
    expect((await assets(b, '?sort=price')).status).toBe(400);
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

describe('logistics: maps, editing and undo', () => {
  it('validates address searches before calling the map service', async () => {
    const b = await brand();
    // These fail validation, so Nominatim is never called from the tests.
    expect((await geocode(b, '?q=ab')).status).toBe(400);
    expect((await geocode(b, '?q=Tunis&lat=36.8')).status).toBe(400);
    expect((await reverse(b, '?lat=95&lng=10')).status).toBe(400);
    expect((await reverse(b, '?lng=10')).status).toBe(400);
  });

  it('keeps a pin for each place, which can be moved or removed', async () => {
    const b = await brand();
    const site = (await addPlace(b, { kind: 'site', name: 'Carrefour La Marsa', location: { lat: 36.878235, lng: 10.324789 } })).body;
    expect(site.location).toEqual({ lat: 36.878235, lng: 10.324789 });
    expect((await editPlace(b, site.id, { location: { lat: 36.88, lng: 10.33 }, address: 'Avenue de la République' })).body).toMatchObject({ location: { lat: 36.88, lng: 10.33 }, address: 'Avenue de la République' });
    expect((await editPlace(b, site.id, { location: null })).body.location).toBeNull();
    expect((await addPlace(b, { kind: 'site', name: 'x', location: { lat: 100, lng: 0 } })).status).toBe(400);
  });

  it('edits a piece, and retires it for good', async () => {
    const { b, codes, depot, site } = await stocked();
    expect((await editAsset(b, codes[0], { name: 'Roll-up Hiver', valueCents: null, category: 'banner' })).status).toBe(400); // no "banner" category
    const edited = await editAsset(b, codes[0], { name: 'Roll-up Hiver', valueCents: null });
    expect(edited.body).toMatchObject({ name: 'Roll-up Hiver', valueCents: null });
    expect((await editAsset(b, codes[0], {})).status).toBe(400);

    const gone = await retire(b, codes[0], { note: 'Toile déchirée' });
    expect(gone.status).toBe(200);
    expect(gone.body).toMatchObject({ place: null });
    expect(gone.body.retiredAt).toBeTruthy();
    expect((await retire(b, codes[0])).body.code).toBe('ALREADY_RETIRED');
    expect((await assets(b)).body.map((a: { code: string }) => a.code)).not.toContain(codes[0]);
    expect((await assets(b, '?retired=1')).body.map((a: { code: string }) => a.code)).toEqual([codes[0]]);
    expect((await editAsset(b, codes[0], { name: 'x' })).status).toBe(404);
    expect((await condition(b, codes[0], { condition: 'worn' })).status).toBe(404);
    const res = await move(b, { codes: [codes[0], codes[1]], to: { status: 'site', placeId: site.id } });
    expect(res.body).toMatchObject({ retired: [codes[0]], notFound: [] });
    expect((await passport(b, codes[0])).body.events[0]).toMatchObject({ type: 'retired', note: 'Toile déchirée', from: { status: 'depot' } });

    // Once the depot's last pieces are retired, it can be archived.
    await retire(b, codes[2]);
    expect((await editPlace(b, depot.id, { archived: true })).body.archived).toBe(true);
  });

  it('does not apply a scan session twice when it is sent again', async () => {
    const { b, codes, site } = await stocked();
    const batchId = 'b9a7c1e2-3d4f-4a5b-8c6d-7e8f9a0b1c2d';
    const first = await move(b, { batchId, codes, to: { status: 'site', placeId: site.id } });
    expect(first.body).toMatchObject({ batchId, alreadyApplied: false });
    expect(first.body.moved).toHaveLength(3);
    const again = await move(b, { batchId, codes, to: { status: 'lost' } });
    expect(again.body).toMatchObject({ batchId, alreadyApplied: true, moved: [] });
    expect((await assets(b, '?status=site')).body).toHaveLength(3);
    expect(await AssetEvent.countDocuments({ type: 'moved' })).toBe(3);
  });

  it('gives the offline copy: every piece (retired too), every place, each history newest first', async () => {
    const { b, codes, site } = await stocked();
    await move(b, { codes: [codes[0]], to: { status: 'site', placeId: site.id } });
    await retire(b, codes[2]);
    const res = await snapshot(b);
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('COMPANY');
    expect(res.body.assets).toHaveLength(3);
    expect(res.body.assets.find((a: { code: string }) => a.code === codes[2]).retiredAt).not.toBeNull();
    expect(res.body.places).toHaveLength(2);
    expect(res.body.history[codes[0]].map((e: { type: string }) => e.type)).toEqual(['moved', 'created']);
    expect(res.body.history[codes[0]][0].to.place.id).toBe(site.id);
    expect(res.body.orders).toEqual([]); // orders and runs travel in the same copy (lot 2)
    expect(res.body.tours).toEqual([]);
  });

  it('does not save a condition report twice when it is sent again from the offline queue', async () => {
    const { b, codes } = await stocked();
    const batchId = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
    expect((await condition(b, codes[0], { batchId, condition: 'damaged' })).body.condition).toBe('damaged');
    const again = await condition(b, codes[0], { batchId, condition: 'good' });
    expect(again.status).toBe(200);
    expect(again.body.condition).toBe('damaged');
    expect(await AssetEvent.countDocuments({ type: 'condition' })).toBe(1);
  });

  it('undoes a scan session, leaving pieces that moved again since', async () => {
    const { b, codes, depot, site } = await stocked();
    const { batchId } = (await move(b, { codes, to: { status: 'site', placeId: site.id } })).body;
    await move(b, { codes: [codes[2]], to: { status: 'maintenance' } }); // moved again since
    const res = await undo(b, batchId);
    expect(res.status).toBe(200);
    expect(res.body.reverted.map((a: { code: string }) => a.code).sort()).toEqual([codes[0], codes[1]].sort());
    expect(res.body.skipped).toEqual([codes[2]]);
    const p = (await passport(b, codes[0])).body;
    expect(p.asset).toMatchObject({ status: 'depot', place: { id: depot.id } });
    expect(p.events[0]).toMatchObject({ type: 'undone', from: { status: 'site' }, to: { status: 'depot', place: { id: depot.id } } });
    expect((await undo(b, batchId)).body.reverted).toEqual([]); // nothing left to undo

    const other = await brand('other@test.dev');
    expect((await undo(other, batchId)).status).toBe(404);
    expect((await undo(b, 'not-a-uuid')).status).toBe(400);

    const late = (await move(b, { codes: [codes[0]], to: { status: 'site', placeId: site.id } })).body.batchId;
    await AssetEvent.updateMany({ batchId: late }, { $set: { at: new Date(Date.now() - 20 * 60 * 1000) } });
    const expired = await undo(b, late);
    expect(expired.status).toBe(409);
    expect(expired.body.code).toBe('UNDO_EXPIRED');
  });
});
