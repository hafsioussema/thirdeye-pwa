import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { DELETE as deleteRoute } from '@/app/api/stores/[id]/route';
import { GET as fileGet, PUT as filePut } from '@/app/api/stores/[id]/scan/file/[name]/route';
import { DELETE as scanDelete, GET as scanMode, PATCH as scanAttach } from '@/app/api/stores/[id]/scan/route';
import { PATCH as scanSettings } from '@/app/api/stores/[id]/scan/settings/route';
import { POST as scanToken } from '@/app/api/stores/[id]/scan/token/route';
import { DELETE as standDelete, PATCH as standPatch } from '@/app/api/stores/[id]/stands/[standId]/route';
import { POST as standPost } from '@/app/api/stores/[id]/stands/route';
import { POST as createRoute } from '@/app/api/stores/route';
import { GET as listRoute } from '@/app/api/stores/catalog/route';
import { GET as searchRoute } from '@/app/api/stores/search/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { Store } from '@/models/CatalogStore';
import { TeamAssignment } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const pmUser = async (email = 'pm@test.dev') => loginAs((await makeUser(Role.PROJECT_MANAGER, { email, hired: true })).email);

const list = (c: Client) => c.call(listRoute, 'GET', '/api/stores/catalog');
const create = (c: Client, body: Record<string, unknown>) => c.call(createRoute, 'POST', '/api/stores', { body });
const search = (c: Client, qs: string) => c.call(searchRoute, 'GET', `/api/stores/search?${qs}`);
const remove = (c: Client, id: string) => c.call(deleteRoute, 'DELETE', `/api/stores/${id}`, { params: { id } });
const mode = (c: Client, id: string) => c.call(scanMode, 'GET', `/api/stores/${id}/scan`, { params: { id } });
const put = (c: Client, id: string, name: string, content: string) => c.call(filePut, 'PUT', `/api/stores/${id}/scan/file/${name}`, { params: { id, name }, body: content });
const getFile = (c: Client, id: string, name: string) => c.call(fileGet, 'GET', `/api/stores/${id}/scan/file/${name}`, { params: { id, name } });
const attach = (c: Client, id: string, body: Record<string, unknown>) => c.call(scanAttach, 'PATCH', `/api/stores/${id}/scan`, { params: { id }, body });
const settings = (c: Client, id: string, body: Record<string, unknown>) => c.call(scanSettings, 'PATCH', `/api/stores/${id}/scan/settings`, { params: { id }, body });
const unscan = (c: Client, id: string) => c.call(scanDelete, 'DELETE', `/api/stores/${id}/scan`, { params: { id } });
const addStand = (c: Client, id: string, body: Record<string, unknown>) => c.call(standPost, 'POST', `/api/stores/${id}/stands`, { params: { id }, body });
const editStand = (c: Client, id: string, standId: string, body: Record<string, unknown>) =>
  c.call(standPatch, 'PATCH', `/api/stores/${id}/stands/${standId}`, { params: { id, standId }, body });
const dropStand = (c: Client, id: string, standId: string) => c.call(standDelete, 'DELETE', `/api/stores/${id}/stands/${standId}`, { params: { id, standId } });
const token = (c: Client, id: string) =>
  c.call(scanToken, 'POST', `/api/stores/${id}/scan/token`, { params: { id }, body: { type: 'blob.generate-client-token', payload: { pathname: `stores/${id}/scan.spz`, multipart: false, clientPayload: null } } });

const marsa = { name: 'Monoprix Express La Marsa', location: { lat: 36.889746, lng: 10.321257 } };
const outline = [[10.321319, 36.889892], [10.321061, 36.889743], [10.321197, 36.889599], [10.32145, 36.889745], [10.321319, 36.889892]];
const scanFolders: string[] = [];

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), Store.init(), TeamAssignment.init()]);
});
afterAll(async () => {
  for (const id of scanFolders) await rm(join(process.cwd(), '.data', 'scans', id), { recursive: true, force: true });
  await mongoose.disconnect();
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), Store.deleteMany({}), TeamAssignment.deleteMany({})]);
});
afterEach(() => vi.restoreAllMocks());

describe('stores: access', () => {
  it('only a hired project manager can use the catalog', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.HR_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true })).email);
      expect((await list(c)).status).toBe(403);
      expect((await create(c, marsa)).status).toBe(403);
      expect((await search(c, 'q=monoprix')).status).toBe(403);
      expect((await mode(c, '0123456789abcdef01234567')).status).toBe(403);
      expect((await addStand(c, '0123456789abcdef01234567', { name: 'Ooredoo', template: 'telecom', primary: '#E30613', accent: '#FFFFFF' })).status).toBe(403);
      expect((await dropStand(c, '0123456789abcdef01234567', '0123456789abcdef01234568')).status).toBe(403);
    }
  });

  it('blocks an applicant project manager with NOT_HIRED', async () => {
    const c = await loginAs((await makeUser(Role.PROJECT_MANAGER)).email);
    const stand = { name: 'Ooredoo', template: 'telecom', primary: '#E30613', accent: '#FFFFFF' };
    for (const res of [await list(c), await create(c, marsa), await search(c, 'q=monoprix'), await addStand(c, '0123456789abcdef01234567', stand)]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_HIRED');
    }
  });
});

describe('stores: the shared catalog', () => {
  it('adds a real store once, and every PM sees it; only who added it can remove it', async () => {
    const pm = await pmUser();
    const other = await pmUser('pm2@test.dev');
    const res = await create(pm, { ...marsa, footprint: outline, address: 'La Marsa, Tunis', osm: { type: 'way', id: 123 } });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: marsa.name, mine: true, scan: null, address: 'La Marsa, Tunis' });
    expect(res.body.key).toBe('monoprix express la marsa|36.88975|10.32126');

    const again = await create(other, { ...marsa, name: 'monoprix express la marsa' }); // same store, other spelling
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('STORE_EXISTS');

    const seen = await list(other);
    expect(seen.body).toHaveLength(1);
    expect(seen.body[0]).toMatchObject({ id: res.body.id, mine: false });

    expect((await remove(other, res.body.id)).status).toBe(404);
    expect((await remove(pm, res.body.id)).status).toBe(204);
    expect((await list(pm)).body).toEqual([]);
  });

  it('refuses the same place under another name, and names the store already there', async () => {
    const pm = await pmUser();
    const first = (await create(pm, { ...marsa, footprint: outline })).body;

    // Another name, pin inside its building (OpenStreetMap names the shop and the building).
    const inBuilding = await create(pm, { name: 'Monoprix', location: { lat: 36.88985, lng: 10.32131 } });
    expect(inBuilding.status).toBe(409);
    expect(inBuilding.body).toMatchObject({ code: 'STORE_EXISTS', details: { store: { key: first.key, name: marsa.name } } });

    // Another name, a building drawn around the existing pin.
    const around = await create(pm, { name: 'MG La Marsa', location: { lat: 36.8905, lng: 10.3213 }, footprint: [[10.3205, 36.8890], [10.3220, 36.8890], [10.3220, 36.8910], [10.3205, 36.8910], [10.3205, 36.8890]] });
    expect(around.status).toBe(409);

    // About 20 m away, no building: still the same store.
    expect((await create(pm, { name: 'Monoprix Marsa', location: { lat: 36.889926, lng: 10.321257 } })).status).toBe(409);

    // About 110 m away: another store.
    expect((await create(pm, { name: 'Aziza La Marsa', location: { lat: 36.890746, lng: 10.321257 } })).status).toBe(201);
    expect((await list(pm)).body).toHaveLength(2);
  });

  it('refuses bad stores and smuggled fields', async () => {
    const pm = await pmUser();
    expect((await create(pm, { ...marsa, name: '' })).status).toBe(400);
    expect((await create(pm, { ...marsa, location: { lat: 95, lng: 10 } })).status).toBe(400);
    expect((await create(pm, { ...marsa, footprint: [[10.9, 36.1], [10.91, 36.1], [10.91, 36.11]] })).status).toBe(400); // far from the pin
    expect((await create(pm, { ...marsa, createdBy: '0123456789abcdef01234567' })).status).toBe(400);
    expect((await create(pm, { ...marsa, scan: { url: 'https://x.dev/a.spz' } })).status).toBe(400);
    expect((await remove(pm, 'nope')).status).toBe(400);
  });
});

describe('stores: search', () => {
  it('lists shops and markets first, with the building outline when OpenStreetMap has one', async () => {
    const pm = await pmUser();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          { osm_type: 'node', osm_id: 1, lat: '36.80', lon: '10.18', name: 'Monoprix', display_name: 'Monoprix, Avenue Habib Bourguiba, Tunis', category: 'amenity', type: 'parking' },
          { osm_type: 'way', osm_id: 2, lat: '36.889746', lon: '10.321257', name: 'Monoprix Express', display_name: 'Monoprix Express, La Marsa, Tunisia', category: 'shop', type: 'supermarket', geojson: { type: 'Polygon', coordinates: [outline] } },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    const res = await search(pm, 'q=monoprix&lat=36.8&lng=10.2');
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({ name: 'Monoprix Express', kind: 'supermarket', shop: true, osm: { type: 'way', id: 2 }, address: 'La Marsa, Tunisia' });
    expect(res.body[0].footprint).toHaveLength(5);
    expect(res.body[1]).toMatchObject({ name: 'Monoprix', shop: false, footprint: null });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('nominatim.openstreetmap.org/search');
    expect(url).toContain('viewbox=');
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>)['User-Agent']).toMatch(/ThirdEye/);
  });

  it('says when the search service does not answer, and refuses empty searches', async () => {
    const pm = await pmUser();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const res = await search(pm, 'q=monoprix');
    expect(res.status).toBe(502);
    expect(res.body.code).toBe('SEARCH_UNAVAILABLE');
    expect((await search(pm, 'q=a')).status).toBe(400);
    expect((await search(pm, 'q=monoprix&lat=36')).status).toBe(400);
  });
});

describe('stores: 3D scans', () => {
  it('uploads a scan locally in development, attaches it, aligns it and places stands in it', async () => {
    const pm = await pmUser();
    const store = (await create(pm, marsa)).body;
    scanFolders.push(store.id);
    expect((await mode(pm, store.id)).body).toEqual({ mode: 'local' });
    expect((await token(pm, store.id)).status).toBe(503); // no Vercel Blob token in tests

    const up = await put(pm, store.id, 'scan-1.spz', 'not really a scan');
    expect(up.status).toBe(200);
    expect(up.body.url).toBe(`http://localhost:3000/api/stores/${store.id}/scan/file/scan-1.spz`);
    expect((await getFile(pm, store.id, 'scan-1.spz')).body).toBe('not really a scan'); // the file as uploaded

    const attached = await attach(pm, store.id, { url: up.body.url, format: 'spz', size: up.body.size });
    expect(attached.status).toBe(200);
    expect(attached.body.scan).toMatchObject({ url: up.body.url, format: 'spz', transform: { up: 'y', yaw: 0, scale: 1, x: 0, y: 0, z: 0 }, spots: [] });

    const other = await pmUser('pm2@test.dev'); // the catalog is shared: another PM can align it
    const aligned = await settings(other, store.id, { transform: { up: 'z', yaw: 0.5, scale: 1, x: 1, y: -0.2, z: 3 }, spots: [{ key: 'aisle 7', x: 2, z: -5, yaw: 0 }] });
    expect(aligned.status).toBe(200);
    expect(aligned.body.scan).toMatchObject({ transform: { up: 'z', yaw: 0.5, y: -0.2 }, spots: [{ key: 'aisle 7', x: 2, z: -5 }] });

    // Removing: not by the other PM (they neither uploaded it nor added the store), yes by the uploader.
    expect((await unscan(other, store.id)).status).toBe(404);
    const gone = await unscan(pm, store.id);
    expect(gone.body.scan).toBeNull();
    expect(existsSync(join(process.cwd(), '.data', 'scans', store.id, 'scan-1.spz'))).toBe(false);
  });

  it("refuses a URL that is not this store's upload, bad files and settings without a scan", async () => {
    const pm = await pmUser();
    const store = (await create(pm, marsa)).body;
    const other = (await create(pm, { name: 'MG Maxi', location: { lat: 36.870763, lng: 10.308488 } })).body;
    scanFolders.push(store.id, other.id);
    expect((await attach(pm, store.id, { url: 'https://evil.dev/a.spz', format: 'spz', size: 10 })).status).toBe(400);
    expect((await attach(pm, store.id, { url: `http://localhost:3000/api/stores/${other.id}/scan/file/a.spz`, format: 'spz', size: 10 })).status).toBe(400);
    expect((await attach(pm, store.id, { url: `http://localhost:3000/api/stores/${store.id}/scan/file/a.spz`, format: 'exe', size: 10 })).status).toBe(400);
    expect((await put(pm, store.id, 'scan.exe', 'x')).status).toBe(400);
    expect((await put(pm, store.id, '..%2Fpasswd.spz', 'x')).status).toBe(400);
    expect((await put(pm, '0123456789abcdef01234567', 'scan.spz', 'x')).status).toBe(404);
    expect((await settings(pm, store.id, { transform: { up: 'y', yaw: 0, scale: 1, x: 0, y: 0, z: 0 } })).status).toBe(409);
    expect((await settings(pm, store.id, { transform: { up: 'x', yaw: 0, scale: 1, x: 0, y: 0, z: 0 } })).status).toBe(400);
    expect((await settings(pm, store.id, { color: 'red' })).status).toBe(400);
  });
});

describe('stores: stands from templates', () => {
  const ooredoo = { name: 'Ooredoo', template: 'telecom', tagline: 'Le réseau qui vous suit', primary: '#E30613', accent: '#FFFFFF' };

  it('adds, customizes and removes a stand; any PM can, names stay unique', async () => {
    const pm = await pmUser();
    const store = (await create(pm, marsa)).body;
    scanFolders.push(store.id);
    expect(store.stands).toEqual([]);

    const added = await addStand(pm, store.id, { ...ooredoo, spot: { x: 0.3, y: 0.6 } });
    expect(added.status).toBe(201);
    const [stand] = added.body.stands;
    expect(stand).toMatchObject({ key: 'ooredoo', name: 'Ooredoo', template: 'telecom', tagline: 'Le réseau qui vous suit', primary: '#E30613', logoUrl: null, spot: { x: 0.3, y: 0.6 } });
    expect((await list(pm)).body[0].stands).toHaveLength(1);

    // Same name, any spelling: refused.
    const dup = await addStand(pm, store.id, { ...ooredoo, name: '  OOREDOO ', template: 'counter' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('STAND_EXISTS');

    // Another PM customizes it (shared catalog).
    const other = await pmUser('pm2@test.dev');
    const edited = await editStand(other, store.id, stand.id, { template: 'island', primary: '#00A3E0', tagline: null, spot: null });
    expect(edited.status).toBe(200);
    expect(edited.body.stands[0]).toMatchObject({ template: 'island', primary: '#00A3E0', accent: '#FFFFFF', tagline: null, spot: null });

    const second = (await addStand(other, store.id, { name: 'Danone', template: 'endcap', primary: '#0055A4', accent: '#F5F5F5' })).body.stands[1];
    expect((await editStand(pm, store.id, second.id, { name: 'ooredoo' })).status).toBe(409);

    const dropped = await dropStand(other, store.id, second.id);
    expect(dropped.status).toBe(200);
    expect(dropped.body.stands.map((s: { name: string }) => s.name)).toEqual(['Ooredoo']);
    expect((await dropStand(pm, store.id, second.id)).status).toBe(404);
  });

  it("renaming moves the stand's spot in the scan; a logo is this store's uploaded image", async () => {
    const pm = await pmUser();
    const store = (await create(pm, marsa)).body;
    const other = (await create(pm, { name: 'MG Maxi', location: { lat: 36.870763, lng: 10.308488 } })).body;
    scanFolders.push(store.id, other.id);
    const stand = (await addStand(pm, store.id, ooredoo)).body.stands[0];
    const up = await put(pm, store.id, 'scan-1.spz', 'scan');
    await attach(pm, store.id, { url: up.body.url, format: 'spz', size: up.body.size });
    await settings(pm, store.id, { spots: [{ key: 'ooredoo', x: 2, z: -5, yaw: 0 }] });

    // The caller's promoters on it follow the new name; another PM's team is never touched.
    const sp = await makeUser(Role.SALES_PROMOTER, { email: 'sp@test.dev', hired: true });
    const otherPm = await makeUser(Role.PROJECT_MANAGER, { email: 'pm2@test.dev', hired: true });
    const today = new Date(new Date().toISOString().slice(0, 10));
    const row = { storeName: marsa.name, location: marsa.location, startsAt: today, endsAt: today };
    const pmId = (await User.findOne({ email: 'pm@test.dev' }).lean())!._id;
    const mine = await TeamAssignment.create({ ...row, projectManagerId: pmId, promoterId: sp._id, place: 'ooredoo', createdBy: pmId });
    const theirs = await TeamAssignment.create({ ...row, projectManagerId: otherPm._id, promoterId: sp._id, place: 'Ooredoo', createdBy: otherPm._id });
    const renamed = await editStand(pm, store.id, stand.id, { name: 'Ooredoo Fibre' });
    expect(renamed.body.stands[0]).toMatchObject({ key: 'ooredoo fibre', name: 'Ooredoo Fibre' });
    expect((await TeamAssignment.findById(mine._id).lean())!.place).toBe('Ooredoo Fibre');
    expect((await TeamAssignment.findById(theirs._id).lean())!.place).toBe('Ooredoo');
    expect(renamed.body.scan.spots).toEqual([{ key: 'ooredoo fibre', x: 2, z: -5, yaw: 0 }]);

    // A logo: an image uploaded to this store's folder, nothing else.
    const logo = await put(pm, store.id, 'logo-ooredoo.png', 'png bytes');
    expect(logo.status).toBe(200);
    const file = await getFile(pm, store.id, 'logo-ooredoo.png');
    expect(file.headers.get('content-type')).toBe('image/png');
    expect((await editStand(pm, store.id, stand.id, { logoUrl: 'https://evil.dev/logo-a.png' })).status).toBe(400);
    expect((await editStand(pm, store.id, stand.id, { logoUrl: `http://localhost:3000/api/stores/${other.id}/scan/file/logo-a.png` })).status).toBe(400);
    expect((await editStand(pm, store.id, stand.id, { logoUrl: up.body.url })).status).toBe(400); // the scan is not a logo
    expect((await attach(pm, store.id, { url: logo.body.url, format: 'spz', size: 9 })).status).toBe(400); // nor the logo a scan
    expect((await put(pm, store.id, 'logo-a.svg', '<svg/>')).status).toBe(400);
    const withLogo = await editStand(pm, store.id, stand.id, { logoUrl: logo.body.url });
    expect(withLogo.body.stands[0].logoUrl).toBe(logo.body.url);

    // A new logo replaces the old file; removing the stand removes its logo and its spot.
    const logo2 = await put(pm, store.id, 'logo-ooredoo-2.webp', 'webp bytes');
    await editStand(pm, store.id, stand.id, { logoUrl: logo2.body.url });
    expect(existsSync(join(process.cwd(), '.data', 'scans', store.id, 'logo-ooredoo.png'))).toBe(false);
    const gone = await dropStand(pm, store.id, stand.id);
    expect(gone.body.stands).toEqual([]);
    expect(gone.body.scan.spots).toEqual([]);
    expect(existsSync(join(process.cwd(), '.data', 'scans', store.id, 'logo-ooredoo-2.webp'))).toBe(false);
  });

  it('refuses unknown templates, bad colours, smuggled fields and empty changes', async () => {
    const pm = await pmUser();
    const store = (await create(pm, marsa)).body;
    expect((await addStand(pm, store.id, { ...ooredoo, template: 'castle' })).status).toBe(400);
    expect((await addStand(pm, store.id, { ...ooredoo, primary: 'red' })).status).toBe(400);
    expect((await addStand(pm, store.id, { ...ooredoo, name: '' })).status).toBe(400);
    expect((await addStand(pm, store.id, { ...ooredoo, logoUrl: 'https://evil.dev/x.png' })).status).toBe(400);
    expect((await addStand(pm, store.id, { ...ooredoo, key: 'x' })).status).toBe(400);
    expect((await addStand(pm, '0123456789abcdef01234567', ooredoo)).status).toBe(404);
    const stand = (await addStand(pm, store.id, ooredoo)).body.stands[0];
    expect((await editStand(pm, store.id, stand.id, {})).status).toBe(400);
    expect((await editStand(pm, store.id, stand.id, { accent: '#12345' })).status).toBe(400);
    expect((await editStand(pm, store.id, '0123456789abcdef01234567', { name: 'X' })).status).toBe(404);
  });
});
