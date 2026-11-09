import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as passportRoute, PATCH as editAssetRoute } from '@/app/api/logistics/assets/[code]/route';
import { POST as retireRoute } from '@/app/api/logistics/assets/[code]/retire/route';
import { POST as openRepairRoute } from '@/app/api/logistics/assets/[code]/repairs/route';
import { POST as moveRoute } from '@/app/api/logistics/assets/moves/route';
import { POST as createAssetsRoute } from '@/app/api/logistics/assets/route';
import { POST as arriveRoute } from '@/app/api/logistics/driver/[token]/stops/[orderId]/arrive/route';
import { POST as loadedRoute } from '@/app/api/logistics/driver/[token]/stops/[orderId]/loaded/route';
import { POST as positionRoute } from '@/app/api/logistics/driver/[token]/position/route';
import { GET as driverLoadRoute } from '@/app/api/logistics/driver/[token]/load/route';
import { GET as driverPathRoute } from '@/app/api/logistics/driver/[token]/path/route';
import { GET as driverRoute } from '@/app/api/logistics/driver/[token]/route';
import { POST as driverStartRoute } from '@/app/api/logistics/driver/[token]/start/route';
import { POST as pickRoute } from '@/app/api/logistics/orders/[id]/pick/route';
import { POST as createReturnRoute } from '@/app/api/logistics/orders/[id]/return/route';
import { GET as orderRoute, PATCH as editOrderRoute } from '@/app/api/logistics/orders/[id]/route';
import { GET as ordersRoute, POST as createOrderRoute } from '@/app/api/logistics/orders/route';
import { GET as photoRoute } from '@/app/api/logistics/photos/[id]/route';
import { POST as createPlaceRoute } from '@/app/api/logistics/places/route';
import { GET as snapshotRoute } from '@/app/api/logistics/snapshot/route';
import { POST as confirmRoute } from '@/app/api/logistics/reception/[token]/confirm/route';
import { POST as damageRoute } from '@/app/api/logistics/reception/[token]/damage/route';
import { POST as noteRoute } from '@/app/api/logistics/reception/[token]/delivery-note/route';
import { POST as photosRoute } from '@/app/api/logistics/reception/[token]/photos/route';
import { GET as receptionRoute } from '@/app/api/logistics/reception/[token]/route';
import { PATCH as editRepairRoute } from '@/app/api/logistics/repairs/[id]/route';
import { GET as repairsRoute } from '@/app/api/logistics/repairs/route';
import { POST as linkRoute } from '@/app/api/logistics/tours/[id]/link/route';
import { GET as tourPathRoute } from '@/app/api/logistics/tours/[id]/path/route';
import { GET as tourRoute, PATCH as editTourRoute } from '@/app/api/logistics/tours/[id]/route';
import { GET as toursRoute, POST as createTourRoute } from '@/app/api/logistics/tours/route';
import { POST as vehicleLookupRoute } from '@/app/api/logistics/vehicles/lookup/route';
import { logisticsStats, statsHistory } from '@/lib/logistics/stats';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { Asset } from '@/models/Asset';
import { AssetRepair } from '@/models/AssetRepair';
import { AssetEvent } from '@/models/AssetEvent';
import { LogisticsOrder } from '@/models/LogisticsOrder';
import { LogisticsPhoto } from '@/models/LogisticsPhoto';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { LogisticsTour } from '@/models/LogisticsTour';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
const brand = async (email = 'company@test.dev') => loginAs((await makeUser(Role.COMPANY, { email })).email);
const anon = () => new Client();

const addPlace = (c: Client, body: Record<string, unknown>) => c.call(createPlaceRoute, 'POST', '/api/logistics/places', { body });
const addAssets = (c: Client, body: Record<string, unknown>) => c.call(createAssetsRoute, 'POST', '/api/logistics/assets', { body });
const passport = (c: Client, code: string) => c.call(passportRoute, 'GET', `/api/logistics/assets/${code}`, { params: { code } });
const retire = (c: Client, code: string) => c.call(retireRoute, 'POST', `/api/logistics/assets/${code}/retire`, { params: { code }, body: {} });
const orders = (c: Client, qs = '') => c.call(ordersRoute, 'GET', `/api/logistics/orders${qs}`);
const addOrder = (c: Client, body: Record<string, unknown>) => c.call(createOrderRoute, 'POST', '/api/logistics/orders', { body });
const order = (c: Client, id: string) => c.call(orderRoute, 'GET', `/api/logistics/orders/${id}`, { params: { id } });
const editOrder = (c: Client, id: string, body: Record<string, unknown>) => c.call(editOrderRoute, 'PATCH', `/api/logistics/orders/${id}`, { params: { id }, body });
const pick = (c: Client, id: string, body: Record<string, unknown>) => c.call(pickRoute, 'POST', `/api/logistics/orders/${id}/pick`, { params: { id }, body });
const tours = (c: Client) => c.call(toursRoute, 'GET', '/api/logistics/tours');
const addTour = (c: Client, body: Record<string, unknown>) => c.call(createTourRoute, 'POST', '/api/logistics/tours', { body });
const tour = (c: Client, id: string) => c.call(tourRoute, 'GET', `/api/logistics/tours/${id}`, { params: { id } });
const editTour = (c: Client, id: string, body: Record<string, unknown>) => c.call(editTourRoute, 'PATCH', `/api/logistics/tours/${id}`, { params: { id }, body });
const link = (c: Client, id: string) => c.call(linkRoute, 'POST', `/api/logistics/tours/${id}/link`, { params: { id } });
const tourPath = (c: Client, id: string) => c.call(tourPathRoute, 'GET', `/api/logistics/tours/${id}/path`, { params: { id } });
const driverPath = (token: string, qs = '') => anon().call(driverPathRoute, 'GET', `/api/logistics/driver/${token}/path${qs}`, { params: { token } });
const photo = (c: Client, id: string) => c.call(photoRoute, 'GET', `/api/logistics/photos/${id}`, { params: { id } });
const tokenOf = (path: string) => path.split('/').pop()!;
const createReturn = (c: Client, id: string, body: Record<string, unknown>) => c.call(createReturnRoute, 'POST', `/api/logistics/orders/${id}/return`, { params: { id }, body });
const loaded = (token: string, orderId: string) => anon().call(loadedRoute, 'POST', `/api/logistics/driver/${token}/stops/${orderId}/loaded`, { params: { token, orderId } });
const assess = (token: string, photoId: string) => anon().call(damageRoute, 'POST', `/api/logistics/reception/${token}/damage`, { params: { token }, body: { photoId } });
const repairs = (c: Client) => c.call(repairsRoute, 'GET', '/api/logistics/repairs');
const openRepair = (c: Client, code: string, body: Record<string, unknown>) => c.call(openRepairRoute, 'POST', `/api/logistics/assets/${code}/repairs`, { params: { code }, body });
const editRepair = (c: Client, id: string, body: Record<string, unknown>) => c.call(editRepairRoute, 'PATCH', `/api/logistics/repairs/${id}`, { params: { id }, body });
const move = (c: Client, body: Record<string, unknown>) => c.call(moveRoute, 'POST', '/api/logistics/assets/moves', { body });
const editAsset = (c: Client, code: string, body: Record<string, unknown>) => c.call(editAssetRoute, 'PATCH', `/api/logistics/assets/${code}`, { params: { code }, body });
const driverLoad = (token: string) => anon().call(driverLoadRoute, 'GET', `/api/logistics/driver/${token}/load`, { params: { token } });
const vehicleLookup = (c: Client, model: string) => c.call(vehicleLookupRoute, 'POST', '/api/logistics/vehicles/lookup', { body: { model } });
const driver = (token: string) => anon().call(driverRoute, 'GET', `/api/logistics/driver/${token}`, { params: { token } });
const driverStart = (token: string) => anon().call(driverStartRoute, 'POST', `/api/logistics/driver/${token}/start`, { params: { token } });
const position = (token: string, body: Record<string, unknown>) => anon().call(positionRoute, 'POST', `/api/logistics/driver/${token}/position`, { params: { token }, body });
const arrive = (token: string, orderId: string) => anon().call(arriveRoute, 'POST', `/api/logistics/driver/${token}/stops/${orderId}/arrive`, { params: { token, orderId } });
const reception = (token: string) => anon().call(receptionRoute, 'GET', `/api/logistics/reception/${token}`, { params: { token } });
const sendPhoto = (token: string, body: Record<string, unknown>) => anon().call(photosRoute, 'POST', `/api/logistics/reception/${token}/photos`, { params: { token }, body });
const readNote = (token: string, photoId: string) => anon().call(noteRoute, 'POST', `/api/logistics/reception/${token}/delivery-note`, { params: { token }, body: { photoId } });
const confirm = (token: string, body: Record<string, unknown>) => anon().call(confirmRoute, 'POST', `/api/logistics/reception/${token}/confirm`, { params: { token }, body });

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]).toString('base64');
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const today = new Date().toISOString().slice(0, 10);

/** A brand with a depot (Ben Arous), two sites north of it, 3 roll-ups and 1 counter in the depot. */
async function stocked(c?: Client) {
  const b = c ?? (await brand());
  const depot = (await addPlace(b, { kind: 'depot', name: 'Dépôt Ben Arous', location: { lat: 36.75, lng: 10.23 } })).body;
  const far = (await addPlace(b, { kind: 'site', name: 'Carrefour La Marsa', location: { lat: 36.88, lng: 10.32 } })).body;
  const near = (await addPlace(b, { kind: 'site', name: 'Géant Tunis', location: { lat: 36.8, lng: 10.18 } })).body;
  const rollups = (await addAssets(b, { name: 'Roll-up Été', category: 'rollup', quantity: 3, placeId: depot.id })).body.map((a: { code: string }) => a.code) as string[];
  const [counter] = (await addAssets(b, { name: 'Comptoir', category: 'counter', quantity: 1, placeId: depot.id })).body.map((a: { code: string }) => a.code) as string[];
  return { b, depot, far, near, rollups, counter };
}

/** An order for 2 roll-ups + 1 counter, confirmed and fully picked (ready). */
async function readyOrder() {
  const s = await stocked();
  const o = (await addOrder(s.b, { siteId: s.far.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 2 }, { category: 'counter', quantity: 1 }] })).body;
  await editOrder(s.b, o.id, { status: 'confirmed' });
  const picked = await pick(s.b, o.id, { codes: [s.rollups[0], s.rollups[1], s.counter], batchId: uuid(1) });
  expect(picked.body.order.status).toBe('ready');
  return { ...s, order: picked.body.order };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), LogisticsPlace.init(), Asset.init(), AssetEvent.init(), LogisticsOrder.init(), LogisticsTour.init(), LogisticsPhoto.init(), AssetRepair.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), LogisticsPlace.deleteMany({}), Asset.deleteMany({}), AssetEvent.deleteMany({}),
    LogisticsOrder.deleteMany({}), LogisticsTour.deleteMany({}), LogisticsPhoto.deleteMany({}), AssetRepair.deleteMany({}),
  ]);
});

describe('delivery: access', () => {
  it('only a brand can manage orders, runs and photos', async () => {
    const id = String(new mongoose.Types.ObjectId());
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true })).email);
      for (const res of [
        await orders(c), await addOrder(c, { siteId: id, depotId: id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] }),
        await order(c, id), await editOrder(c, id, { note: 'x' }), await pick(c, id, { codes: ['K7QX3M'], batchId: uuid(9) }),
        await tours(c), await addTour(c, { date: today, depotId: id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [id] }),
        await tour(c, id), await editTour(c, id, { action: 'optimize' }), await link(c, id), await photo(c, id), await tourPath(c, id),
        await vehicleLookup(c, 'Peugeot Boxer L3H2'), await createReturn(c, id, { date: today }), await repairs(c), await openRepair(c, 'K7QX3M', { problem: 'x' }), await editRepair(c, id, { note: 'x' }),
      ]) expect(res.status).toBe(403);
    }
  });

  it('keeps unhired field staff out', async () => {
    for (const role of [Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { email: `${role}@unhired.dev` })).email);
      expect((await orders(c)).status).toBe(403);
      expect((await tours(c)).status).toBe(403);
      expect((await tourPath(c, String(new mongoose.Types.ObjectId()))).status).toBe(403);
      expect((await vehicleLookup(c, 'Peugeot Boxer L3H2')).status).toBe(403);
      expect((await repairs(c)).status).toBe(403);
      expect((await createReturn(c, String(new mongoose.Types.ObjectId()), { date: today })).status).toBe(403);
      expect((await openRepair(c, 'K7QX3M', { problem: 'x' })).status).toBe(403);
      expect((await editRepair(c, String(new mongoose.Types.ObjectId()), { note: 'x' })).status).toBe(403);
    }
  });

  it("a brand never sees another brand's orders, runs or photos", async () => {
    const { b, order: o, depot } = await readyOrder();
    const t = (await addTour(b, { date: today, depotId: depot.id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [o.id] })).body;
    const p = (await sendPhoto(tokenOf(o.receptionPath), { kind: 'stand', contentType: 'image/jpeg', data: JPEG })).body;
    const other = await brand('other@test.dev');
    expect((await orders(other)).body).toEqual([]);
    expect((await tours(other)).body).toEqual([]);
    expect((await order(other, o.id)).status).toBe(404);
    expect((await tour(other, t.id)).status).toBe(404);
    expect((await tourPath(other, t.id)).status).toBe(404);
    expect((await link(other, t.id)).status).toBe(404);
    expect((await photo(other, p.id)).status).toBe(404);
    expect((await pick(other, o.id, { codes: ['K7QX3M'], batchId: uuid(5) })).status).toBe(404);
  });
});

describe('delivery: orders and picking', () => {
  it('creates a draft, refuses bad places and dates, confirms', async () => {
    const { b, depot, far } = await stocked();
    expect((await addOrder(b, { siteId: depot.id, depotId: depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] })).status).toBe(400);
    expect((await addOrder(b, { siteId: far.id, depotId: depot.id, from: '2026-11-10', to: '2026-11-01', lines: [{ category: 'rollup', quantity: 1 }] })).status).toBe(400);
    const o = await addOrder(b, { siteId: far.id, depotId: depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 2 }] });
    expect(o.status).toBe(201);
    expect(o.body).toMatchObject({ status: 'draft', site: { id: far.id }, lines: [{ category: 'rollup', quantity: 2, picked: 0 }], receptionPath: null });
    expect((await pick(b, o.body.id, { codes: ['K7QX3M'], batchId: uuid(1) })).status).toBe(409); // a draft is not prepared yet
    expect((await editOrder(b, o.body.id, { status: 'confirmed' })).body.status).toBe('confirmed');
    // The offline copy carries the orders (and runs), so the order pages and picking work without a network.
    const copy = (await b.call(snapshotRoute, 'GET', '/api/logistics/snapshot')).body;
    expect(copy.orders.map((x: { id: string; status: string }) => [x.id, x.status])).toEqual([[o.body.id, 'confirmed']]);
    expect(copy.tours).toEqual([]);
  });

  it('picks by scan: right depot, needed category, free, not retired; a session counts once; pieces can go back', async () => {
    const s = await stocked();
    const o = (await addOrder(s.b, { siteId: s.far.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 2 }] })).body;
    await editOrder(s.b, o.id, { status: 'confirmed' });
    await retire(s.b, s.rollups[2]);
    const first = await pick(s.b, o.id, { codes: [s.rollups[0], s.counter, s.rollups[2], 'ZZZZZZ'], batchId: uuid(1) });
    expect(first.body).toMatchObject({ picked: [s.rollups[0]], alreadyApplied: false });
    expect(first.body.refused).toEqual([
      { code: s.counter, reason: 'not_needed' }, { code: s.rollups[2], reason: 'retired' }, { code: 'ZZZZZZ', reason: 'not_found' },
    ]);
    expect(first.body.order.status).toBe('preparing');
    expect((await pick(s.b, o.id, { codes: [s.rollups[1]], batchId: uuid(1) })).body.alreadyApplied).toBe(true);

    // Another order cannot take a piece this one holds.
    const other = (await addOrder(s.b, { siteId: s.near.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] })).body;
    await editOrder(s.b, other.id, { status: 'confirmed' });
    expect((await pick(s.b, other.id, { codes: [s.rollups[0]], batchId: uuid(2) })).body.refused).toEqual([{ code: s.rollups[0], reason: 'taken' }]);

    expect((await pick(s.b, o.id, { codes: [s.rollups[1]], batchId: uuid(3) })).body.order.status).toBe('ready');
    const back = await pick(s.b, o.id, { codes: [s.rollups[1]], batchId: uuid(4), remove: true });
    expect(back.body).toMatchObject({ removed: [s.rollups[1]], order: { status: 'preparing' } });
    // Lines cannot shrink below what is picked; cancelling frees the pieces.
    expect((await editOrder(s.b, o.id, { lines: [{ category: 'counter', quantity: 1 }] })).status).toBe(409);
    expect((await editOrder(s.b, o.id, { status: 'cancelled' })).body).toMatchObject({ status: 'cancelled', picked: [] });
    expect((await pick(s.b, other.id, { codes: [s.rollups[0]], batchId: uuid(5) })).body.picked).toEqual([s.rollups[0]]);
  });
});

describe('delivery: a piece recorded elsewhere', () => {
  it('says where it is recorded, and "it is here" moves it to the depot then picks it, never one another order holds', async () => {
    const s = await stocked();
    const o = (await addOrder(s.b, { siteId: s.far.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 2 }] })).body;
    await editOrder(s.b, o.id, { status: 'confirmed' });
    // A roll-up left at the site (its return was never scanned).
    const other = (await addOrder(s.b, { siteId: s.near.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] })).body;
    await editOrder(s.b, other.id, { status: 'confirmed' });
    await pick(s.b, other.id, { codes: [s.rollups[1]], batchId: uuid(20) });
    await AssetEvent.deleteMany({}); // history does not matter here
    await Asset.updateMany({ code: { $in: [s.rollups[0], s.rollups[1]] } }, { $set: { status: 'site', placeId: new mongoose.Types.ObjectId(s.near.id) } });

    const refused = await pick(s.b, o.id, { codes: [s.rollups[0]], batchId: uuid(21) });
    expect(refused.body.refused).toEqual([{ code: s.rollups[0], reason: 'wrong_place', status: 'site', place: 'Géant Tunis' }]);

    const here = await pick(s.b, o.id, { codes: [s.rollups[0], s.rollups[1]], batchId: uuid(22), here: true });
    expect(here.body.picked).toEqual([s.rollups[0]]);
    expect(here.body.refused).toEqual([{ code: s.rollups[1], reason: 'taken' }]);
    expect((await passport(s.b, s.rollups[0])).body.asset).toMatchObject({ status: 'depot', place: { id: s.depot.id } });
    expect((await passport(s.b, s.rollups[1])).body.asset.status).toBe('site'); // held by the other order: untouched
  });
});

describe('delivery: runs and the driver link', () => {
  it('orders the stops to drive the least, starts from the driver link, follows the driver', async () => {
    const r = await readyOrder();
    const second = (await addOrder(r.b, { siteId: r.near.id, depotId: r.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] })).body;
    await editOrder(r.b, second.id, { status: 'confirmed' });
    await pick(r.b, second.id, { codes: [r.rollups[2]], batchId: uuid(2) });
    expect((await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [r.order.id, String(new mongoose.Types.ObjectId())] })).status).toBe(400);
    // A Tunisian phone number: 8 digits (spaces are fine), nothing else.
    for (const driverPhone of ['1234567', '123456789', '+33 6 12 34 56 78', 'abcdefgh']) {
      expect((await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', driverPhone, orderIds: [r.order.id] })).status).toBe(400);
    }

    const t = await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', driverPhone: '22 123 456', orderIds: [r.order.id, second.id] });
    expect(t.status).toBe(201);
    expect(t.body.stops.map((s: { orderId: string }) => s.orderId)).toEqual([second.id, r.order.id]); // Tunis before La Marsa
    expect(t.body.distanceKm).toBeGreaterThan(0);
    expect(t.body.driverPhone).toBe('22123456');
    expect((await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Master', driverName: 'Sami', orderIds: [second.id] })).status).toBe(409); // already on a run

    const old = tokenOf((await link(r.b, t.body.id)).body.path);
    const token = tokenOf((await link(r.b, t.body.id)).body.path);
    expect((await driver(old)).status).toBe(404); // a new link stops the previous one
    expect((await driver(`${t.body.id}.${'x'.repeat(32)}`)).status).toBe(404);
    const view = await driver(token);
    expect(view.status).toBe(200);
    expect(view.body).not.toHaveProperty('costCents');
    expect(view.body.stops[0].receptionPath).toMatch(/^\/reception\//);

    expect((await position(token, { lat: 36.76, lng: 10.22 })).status).toBe(409); // not started yet
    expect((await driverStart(token)).body.status).toBe('started');
    expect((await passport(r.b, r.rollups[0])).body.asset).toMatchObject({ status: 'transit', place: { id: r.far.id } });
    expect((await order(r.b, r.order.id)).body.status).toBe('in_transit');
    expect((await position(token, { lat: 36.78, lng: 10.2, accuracy: 12, heading: 45, speed: 11.5 })).body).toEqual({ ok: true });
    const followed = (await tour(r.b, t.body.id)).body;
    expect(followed.position).toMatchObject({ lat: 36.78, lng: 10.2, accuracy: 12, heading: 45, speed: 11.5 });

    // The way along the roads (a straight line in tests: no router), from the phone to the next stop not delivered.
    const way = (await driverPath(token, '?lat=36.79&lng=10.21')).body;
    expect(way.stop).toMatchObject({ orderId: second.id, name: 'Géant Tunis' });
    expect(way.road).toMatchObject({ byRoad: false, steps: [], coordinates: [[10.21, 36.79], [10.18, 36.8]] });
    expect((await driverPath(token, '?lat=36.79')).status).toBe(400);
    expect((await driverPath(`${t.body.id}.${'z'.repeat(32)}`)).status).toBe(404);
    const whole = (await tourPath(r.b, t.body.id)).body;
    expect(whole.full.coordinates).toHaveLength(3); // depot, then the two stops
    expect(whole.remaining.coordinates).toEqual([[10.2, 36.78], [10.18, 36.8]]);
    expect(followed.stops.every((s: { eta: string | null }) => s.eta)).toBe(true);
    expect((await arrive(token, second.id)).body.stops[0].arrivedAt).not.toBeNull();

    expect((await editTour(r.b, t.body.id, { costCents: 6000 })).body.costCents).toBe(6000);
    expect((await order(r.b, second.id)).body.costCents).toBe(3000);
    expect((await editTour(r.b, t.body.id, { action: 'finish' })).body.status).toBe('done');
  });

  it('refuses a link once the day after the run is over', async () => {
    const r = await readyOrder();
    const t = (await addTour(r.b, { date: '2020-01-01', depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [r.order.id] })).body;
    const token = tokenOf((await link(r.b, t.id)).body.path);
    expect((await driver(token)).status).toBe(410);
    expect((await driverPath(token)).status).toBe(410);
  });
});

describe('delivery: reception on site', () => {
  it('opens only a ready delivery, with what should arrive', async () => {
    const r = await readyOrder();
    const token = tokenOf(r.order.receptionPath);
    expect((await reception(`${r.order.id}.${'y'.repeat(32)}`)).status).toBe(404);
    const v = await reception(token);
    expect(v.body).toMatchObject({ number: r.order.number, status: 'ready', ai: false });
    expect(v.body.expected.map((e: { code: string }) => e.code).sort()).toEqual([r.rollups[0], r.rollups[1], r.counter].sort());
    expect((await readNote(token, String(new mongoose.Types.ObjectId()))).status).toBe(404);
    await editOrder(r.b, r.order.id, { status: 'cancelled' });
    expect((await reception(token)).status).toBe(404);
  });

  it('takes real images only, small ones', async () => {
    const r = await readyOrder();
    const token = tokenOf(r.order.receptionPath);
    expect((await sendPhoto(token, { kind: 'stand', contentType: 'image/jpeg', data: Buffer.from('<svg/>').toString('base64') })).status).toBe(400);
    expect((await sendPhoto(token, { kind: 'stand', contentType: 'image/png', data: JPEG })).status).toBe(400);
    const p = await sendPhoto(token, { kind: 'delivery_note', contentType: 'image/jpeg', data: JPEG });
    expect(p.status).toBe(201);
    const got = await photo(r.b, p.body.id);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/jpeg');
    // The very bytes that were sent come back (read from MongoDB as a BSON Binary, not a Buffer).
    const raw = await photoRoute(new NextRequest(`http://localhost:3000/api/logistics/photos/${p.body.id}`, { headers: { cookie: Object.entries(r.b.jar).map(([k, v]) => `${k}=${v}`).join('; ') } }), { params: Promise.resolve({ id: p.body.id }) });
    expect(Buffer.from(await raw.arrayBuffer()).toString('base64')).toBe(JPEG);
    // Without a Gemini key the AI says it is unavailable; everything else works by hand.
    expect((await readNote(token, p.body.id)).body.code).toBe('AI_UNAVAILABLE');
  });

  it('confirms: checked pieces on site, missing, extra and damaged become incidents; sent twice, saved once', async () => {
    const r = await readyOrder();
    const t = (await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [r.order.id] })).body;
    await editTour(r.b, t.id, { action: 'start' });
    const token = tokenOf(r.order.receptionPath);
    const dmg = (await sendPhoto(token, { kind: 'damage', contentType: 'image/jpeg', data: JPEG })).body;
    const body = {
      batchId: uuid(7), checked: [r.rollups[0], r.counter], extra: [r.rollups[2]], damaged: [{ code: r.counter, note: 'Coin cassé', photoId: dmg.id }],
      photoIds: [dmg.id], gps: { lat: 36.88, lng: 10.32 }, by: 'Mme Ben Salah',
    };
    const done = await confirm(token, body);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('delivered_issues');
    expect(done.body.reception).toMatchObject({ by: 'Mme Ben Salah', missing: [r.rollups[1]], extra: [r.rollups[2]], damaged: [r.counter] });

    expect((await passport(r.b, r.rollups[0])).body.asset).toMatchObject({ status: 'site', place: { id: r.far.id } });
    expect((await passport(r.b, r.counter)).body.asset).toMatchObject({ status: 'site', condition: 'damaged' });
    expect((await passport(r.b, r.rollups[1])).body.asset.status).toBe('transit'); // missing: still on the road

    const full = (await order(r.b, r.order.id)).body;
    expect(full.incidents.map((i: { type: string; code: string }) => [i.type, i.code])).toEqual([['missing', r.rollups[1]], ['extra', r.rollups[2]], ['damaged', r.counter]]);
    expect(full.incidents[2]).toMatchObject({ note: 'Coin cassé', photoId: dmg.id });
    expect((await tour(r.b, t.id)).body.stops[0].arrivedAt).not.toBeNull();

    const events = await AssetEvent.countDocuments({});
    expect((await confirm(token, body)).status).toBe(200);
    expect(await AssetEvent.countDocuments({})).toBe(events);
    expect((await confirm(token, { ...body, batchId: uuid(8) })).status).toBe(409);
  });

  it('a clean reception is "delivered"', async () => {
    const r = await readyOrder();
    const res = await confirm(tokenOf(r.order.receptionPath), { batchId: uuid(7), checked: [r.rollups[0], r.rollups[1], r.counter] });
    expect(res.body.status).toBe('delivered');
    expect((await order(r.b, r.order.id)).body.incidents).toEqual([]);
  });
});

describe('delivery: load plan (lot 3)', () => {
  const kangoo = { model: 'kangoo', l: 181, w: 122, h: 121 };

  it('keeps the van of a run: set on creation, changed, cleared, and only a believable size', async () => {
    const r = await readyOrder();
    for (const cargo of [{ ...kangoo, l: 20 }, { ...kangoo, w: 900 }, { ...kangoo, extra: 1 }, { l: 181, w: 122, h: 121 }]) {
      expect((await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', cargo, driverName: 'Ali', orderIds: [r.order.id] })).status).toBe(400);
    }
    const t = await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo 214 TU 8812', cargo: kangoo, driverName: 'Ali', orderIds: [r.order.id] });
    expect(t.body.cargo).toEqual(kangoo);
    const typed = { model: 'Hyundai H350', l: 378, w: 138, h: 196 };
    expect((await editTour(r.b, t.body.id, { cargo: typed })).body.cargo).toEqual(typed);
    expect((await editTour(r.b, t.body.id, { cargo: null })).body.cargo).toBeNull();
  });

  it('gives the driver link what goes in the van: each piece with its stop and size, a piece\'s own size first', async () => {
    const r = await readyOrder();
    const own = { l: 200, w: 60, h: 110, upright: true, top: false };
    expect((await editAsset(r.b, r.counter, { load: { ...own, l: 0 } })).status).toBe(400);
    expect((await editAsset(r.b, r.counter, { load: own })).body.load).toEqual(own);
    const t = (await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', cargo: kangoo, driverName: 'Ali', orderIds: [r.order.id] })).body;
    const old = tokenOf((await link(r.b, t.id)).body.path);
    const token = tokenOf((await link(r.b, t.id)).body.path);

    const load = await driverLoad(token);
    expect(load.status).toBe(200);
    expect(load.body.cargo).toEqual(kangoo);
    expect(load.body.items).toHaveLength(3);
    expect(load.body.items.find((i: { code: string }) => i.code === r.counter)).toMatchObject({ stop: 1, category: 'counter', load: own });
    expect(load.body.items.find((i: { code: string }) => i.code === r.rollups[0])).toMatchObject({ stop: 1, load: { l: 90, w: 15, h: 15, upright: false, top: true } });
    expect((await driverLoad(old)).status).toBe(404); // a new link stops the previous one
    expect((await driverLoad(`${t.id}.${'x'.repeat(32)}`)).status).toBe(404);

    // Back to the category's size.
    expect((await editAsset(r.b, r.counter, { load: null })).body.load).toBeNull();
    expect((await driverLoad(token)).body.items.find((i: { code: string }) => i.code === r.counter).load).toMatchObject({ l: 120, w: 50, h: 100 });
  });

  it('says AI is not set up instead of guessing a van size', async () => {
    const b = await brand();
    expect((await vehicleLookup(b, 'Peugeot Boxer L3H2')).status).toBe(503);
    expect((await vehicleLookup(b, 'x')).status).toBe(400);
  });
});

describe('delivery: returns and repairs (lot 6)', () => {
  /** An order delivered and received on site: 2 roll-ups + 1 counter there. */
  async function delivered() {
    const r = await readyOrder();
    const t = (await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [r.order.id] })).body;
    const token = tokenOf((await link(r.b, t.id)).body.path);
    await driverStart(token);
    await confirm(tokenOf(r.order.receptionPath), { batchId: uuid(20), checked: [r.rollups[0], r.rollups[1], r.counter] });
    return r;
  }
  /** A return of that order on a started return run. */
  async function onTheRoad() {
    const r = await delivered();
    const back = (await createReturn(r.b, r.order.id, { date: today })).body;
    const t = (await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Master', driverName: 'Sami', orderIds: [back.id] })).body;
    const token = tokenOf((await link(r.b, t.id)).body.path);
    await driverStart(token);
    return { ...r, back, run: t, token };
  }

  it('brings pieces back: a return of what is on site, a run, loaded by the driver, checked at the depot', async () => {
    const s = await onTheRoad();
    const draft = (await addOrder(s.b, { siteId: s.near.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] })).body;
    expect((await createReturn(s.b, draft.id, { date: today })).status).toBe(409); // not delivered yet
    expect(s.back).toMatchObject({ kind: 'return', status: 'ready', returnOf: s.order.id });
    expect(s.back.picked).toHaveLength(3);
    expect(s.back.lines).toEqual(expect.arrayContaining([{ category: 'rollup', quantity: 2, picked: 2 }, { category: 'counter', quantity: 1, picked: 1 }]));
    expect(s.run.kind).toBe('return');

    // The driver's start moves nothing: the pieces wait on site until they are loaded.
    expect((await passport(s.b, s.counter)).body.asset.status).toBe('site');
    expect((await order(s.b, s.back.id)).body.status).toBe('ready');
    const view = (await driver(s.token)).body;
    expect(view.kind).toBe('return');
    expect(view.stops[0].receptionPath).toBeNull();

    expect((await loaded(s.token, s.back.id)).status).toBe(200);
    expect((await passport(s.b, s.counter)).body.asset).toMatchObject({ status: 'transit', place: { id: s.depot.id } });
    expect((await order(s.b, s.back.id)).body.status).toBe('in_transit');
    const events = (await passport(s.b, s.counter)).body.events.length;
    expect((await loaded(s.token, s.back.id)).status).toBe(200); // sent twice, counted once
    expect((await passport(s.b, s.counter)).body.events).toHaveLength(events);
    expect((await driver(s.token)).body.stops[0].arrivedAt).not.toBeNull();

    const checked = await confirm(tokenOf((await order(s.b, s.back.id)).body.receptionPath), { batchId: uuid(21), checked: [s.rollups[0], s.rollups[1], s.counter] });
    expect(checked.body).toMatchObject({ kind: 'return', status: 'delivered' });
    expect((await passport(s.b, s.counter)).body.asset).toMatchObject({ status: 'depot', place: { id: s.depot.id } });
    expect((await createReturn(s.b, s.order.id, { date: today })).status).toBe(409); // nothing left to bring back
  });

  it('never brings a piece back twice, keeps runs of one kind, and a return cannot be edited or prepared', async () => {
    const r = await delivered();
    const part = await createReturn(r.b, r.order.id, { date: today, codes: [r.counter] });
    expect(part.status).toBe(201);
    expect(part.body.picked.map((a: { code: string }) => a.code)).toEqual([r.counter]);
    expect((await createReturn(r.b, r.order.id, { date: today, codes: [r.counter] })).status).toBe(409);
    const rest = await createReturn(r.b, r.order.id, { date: today });
    expect(rest.body.picked).toHaveLength(2);

    const other = (await addOrder(r.b, { siteId: r.near.id, depotId: r.depot.id, from: today, to: today, lines: [{ category: 'rollup', quantity: 1 }] })).body;
    await editOrder(r.b, other.id, { status: 'confirmed' });
    await pick(r.b, other.id, { codes: [r.rollups[2]], batchId: uuid(22) });
    const mixed = await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Master', driverName: 'Sami', orderIds: [part.body.id, other.id] });
    expect(mixed.status).toBe(409);
    expect(mixed.body.code).toBe('MIXED_RUN');

    expect((await editOrder(r.b, part.body.id, { note: 'x' })).status).toBe(409);
    expect((await pick(r.b, part.body.id, { codes: [r.counter], batchId: uuid(23) })).status).toBe(409);
    expect((await editOrder(r.b, part.body.id, { status: 'cancelled' })).body.status).toBe('cancelled');
    expect((await createReturn(r.b, r.order.id, { date: today, codes: [r.counter] })).status).toBe(201); // free again
  });

  it('a damaged piece opens a repair file and cannot be picked; a missing one can be declared lost', async () => {
    const s = await onTheRoad();
    await loaded(s.token, s.back.id);
    const path = tokenOf((await order(s.b, s.back.id)).body.receptionPath);
    const shot = (await sendPhoto(path, { kind: 'damage', contentType: 'image/jpeg', data: JPEG })).body;
    expect((await assess(path, shot.id)).status).toBe(503); // no AI key in tests
    expect((await assess(path, String(new mongoose.Types.ObjectId()))).status).toBe(404);
    const done = await confirm(path, { batchId: uuid(24), checked: [s.rollups[0], s.counter], damaged: [{ code: s.counter, note: 'Plateau fendu', photoId: shot.id }] });
    expect(done.body.status).toBe('delivered_issues');

    const files = (await repairs(s.b)).body;
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ code: s.counter, status: 'todo', problem: 'Plateau fendu', photoId: shot.id, orderId: s.back.id });
    const counter = (await passport(s.b, s.counter)).body;
    expect(counter.asset).toMatchObject({ status: 'depot', condition: 'damaged', inRepair: true });
    expect(counter.repairs).toHaveLength(1);

    const next = (await addOrder(s.b, { siteId: s.near.id, depotId: s.depot.id, from: today, to: today, lines: [{ category: 'counter', quantity: 1 }] })).body;
    await editOrder(s.b, next.id, { status: 'confirmed' });
    expect((await pick(s.b, next.id, { codes: [s.counter], batchId: uuid(25) })).body.refused).toEqual([{ code: s.counter, reason: 'in_repair' }]);

    // The roll-up that did not come back is still recorded on its way: the brand can close it as lost.
    expect((await order(s.b, s.back.id)).body.incidents.find((i: { type: string }) => i.type === 'missing').code).toBe(s.rollups[1]);
    expect((await move(s.b, { codes: [s.rollups[1]], to: { status: 'lost' }, note: 'Déclarée perdue' })).status).toBe(200);
    expect((await passport(s.b, s.rollups[1])).body.asset.status).toBe('lost');
  });

  it('follows a repair to its end: sent, repaired back to the depot, or retired', async () => {
    const { b, depot, rollups, counter } = await stocked();
    expect((await openRepair(b, rollups[0], { problem: '' })).status).toBe(400);
    const file = (await openRepair(b, rollups[0], { problem: 'Toile déchirée' })).body;
    expect((await openRepair(b, rollups[0], { problem: 'Encore' })).status).toBe(409);

    expect((await editRepair(b, file.id, { action: 'done' })).status).toBe(400); // needs a depot
    const sent = await editRepair(b, file.id, { repairer: 'Atelier Sami', costCents: 4500, action: 'send' });
    expect(sent.body).toMatchObject({ status: 'at_repairer', repairer: 'Atelier Sami', costCents: 4500 });
    expect((await passport(b, rollups[0])).body.asset.status).toBe('maintenance');
    expect((await editRepair(b, file.id, { action: 'send' })).status).toBe(409);

    const back = await editRepair(b, file.id, { action: 'done', depotId: depot.id });
    expect(back.body.status).toBe('done');
    expect(back.body.closedAt).not.toBeNull();
    expect((await passport(b, rollups[0])).body.asset).toMatchObject({ status: 'depot', condition: 'good', inRepair: false, place: { id: depot.id } });
    expect((await editRepair(b, file.id, { note: 'x' })).status).toBe(409); // closed

    const lost = (await openRepair(b, counter, { problem: 'Cassé net' })).body;
    expect((await editRepair(b, lost.id, { action: 'scrap' })).body.status).toBe('scrapped');
    expect((await passport(b, counter)).body.asset.retiredAt).not.toBeNull();
  });

  it("keeps a brand's returns and repairs its own, and links honest", async () => {
    const s = await onTheRoad();
    const file = (await openRepair(s.b, s.rollups[2], { problem: 'Toile déchirée' })).body;
    const other = await brand('other@test.dev');
    expect((await createReturn(other, s.order.id, { date: today })).status).toBe(404);
    expect((await repairs(other)).body).toEqual([]);
    expect((await editRepair(other, file.id, { note: 'x' })).status).toBe(404);
    expect((await openRepair(other, s.rollups[2], { problem: 'x' })).status).toBe(404);

    expect((await loaded(`${s.run.id}.${'x'.repeat(32)}`, s.back.id)).status).toBe(404);
    const fresh = tokenOf((await link(s.b, s.run.id)).body.path);
    expect((await loaded(s.token, s.back.id)).status).toBe(404); // a new link stops the previous one
    expect((await loaded(fresh, String(new mongoose.Types.ObjectId()))).status).toBe(404);
    expect((await assess(`${s.back.id}.${'x'.repeat(32)}`, String(new mongoose.Types.ObjectId()))).status).toBe(404);
  });

  it('the dashboard adds up the real offline copy: costs, repairs, quality and what needs doing', async () => {
    const s = await delivered();
    expect((await openRepair(s.b, s.rollups[2], { problem: 'Toile déchirée' })).status).toBe(201);
    const file = (await repairs(s.b)).body[0];
    await editRepair(s.b, file.id, { costCents: 4500 });
    const run = (await tours(s.b)).body[0];
    await editTour(s.b, run.id, { costCents: 12000 });

    const copy = (await s.b.call(snapshotRoute, 'GET', '/api/logistics/snapshot')).body;
    const stats = logisticsStats({ ...copy, history: statsHistory(copy.history) }, null, today);
    expect(stats.fleet.pieces).toBe(4);
    expect(stats.fleet.out).toBe(3);
    expect(stats.costs).toMatchObject({ transport: 12000, repair: 4500, loss: 0, total: 16500 });
    expect(stats.tied).toMatchObject({ count: 1, repair: { count: 1 } });
    expect(stats.quality).toMatchObject({ received: 1, cleanPct: 100, late: 0 });
    expect(stats.watch.map((w) => w.code)).toEqual([s.rollups[2]]);
    expect(stats.stores).toEqual([{ name: 'Carrefour La Marsa', cents: 12000 }]);
    // Notes, names and positions stay out of what the page sends.
    expect(JSON.stringify(statsHistory(copy.history))).not.toContain('Tournée');
  });

  it('only a return run loads at its stops, and reads older orders and runs as deliveries', async () => {
    const r = await readyOrder();
    const t = (await addTour(r.b, { date: today, depotId: r.depot.id, vehicle: 'Kangoo', driverName: 'Ali', orderIds: [r.order.id] })).body;
    const token = tokenOf((await link(r.b, t.id)).body.path);
    await driverStart(token);
    expect((await loaded(token, r.order.id)).status).toBe(409);

    await LogisticsOrder.collection.updateOne({ _id: new mongoose.Types.ObjectId(r.order.id) }, { $unset: { kind: '' } });
    await LogisticsTour.collection.updateOne({ _id: new mongoose.Types.ObjectId(t.id) }, { $unset: { kind: '' } });
    expect((await order(r.b, r.order.id)).body.kind).toBe('delivery');
    expect((await tour(r.b, t.id)).body.kind).toBe('delivery');
  });
});
