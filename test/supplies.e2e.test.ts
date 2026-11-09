import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as countRoute, POST as sendCountRoute } from '@/app/api/logistics/count/[token]/route';
import { PATCH as editPlaceRoute } from '@/app/api/logistics/places/[id]/route';
import { POST as createReturnRoute } from '@/app/api/logistics/orders/[id]/return/route';
import { PATCH as editOrderRoute } from '@/app/api/logistics/orders/[id]/route';
import { POST as prepareRoute } from '@/app/api/logistics/orders/[id]/supplies/route';
import { POST as createOrderRoute } from '@/app/api/logistics/orders/route';
import { POST as confirmRoute } from '@/app/api/logistics/reception/[token]/confirm/route';
import { GET as receptionRoute } from '@/app/api/logistics/reception/[token]/route';
import { PATCH as editTourRoute } from '@/app/api/logistics/tours/[id]/route';
import { POST as createTourRoute } from '@/app/api/logistics/tours/route';
import { POST as createPlaceRoute } from '@/app/api/logistics/places/route';
import { GET as snapshotRoute } from '@/app/api/logistics/snapshot/route';
import { PATCH as editSupplyRoute } from '@/app/api/logistics/supplies/[id]/route';
import { POST as stockRoute } from '@/app/api/logistics/supplies/[id]/stock/route';
import { GET as suppliesRoute, POST as createSupplyRoute } from '@/app/api/logistics/supplies/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { forecastAll } from '@/lib/logistics/supply-forecast';
import { Consumable } from '@/models/Consumable';
import { ConsumableMove } from '@/models/ConsumableMove';
import { LogisticsOrder } from '@/models/LogisticsOrder';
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
const editPlace = (c: Client, id: string, body: Record<string, unknown>) => c.call(editPlaceRoute, 'PATCH', `/api/logistics/places/${id}`, { params: { id }, body });
const supplies = (c: Client) => c.call(suppliesRoute, 'GET', '/api/logistics/supplies');
const addSupply = (c: Client, body: Record<string, unknown>) => c.call(createSupplyRoute, 'POST', '/api/logistics/supplies', { body });
const editSupply = (c: Client, id: string, body: Record<string, unknown>) => c.call(editSupplyRoute, 'PATCH', `/api/logistics/supplies/${id}`, { params: { id }, body });
const stock = (c: Client, id: string, body: Record<string, unknown>) => c.call(stockRoute, 'POST', `/api/logistics/supplies/${id}/stock`, { params: { id }, body });
const countPage = (token: string) => anon().call(countRoute, 'GET', `/api/logistics/count/${token}`, { params: { token } });
const sendCount = (token: string, body: Record<string, unknown>) => anon().call(sendCountRoute, 'POST', `/api/logistics/count/${token}`, { params: { token }, body });
const snapshot = (c: Client) => c.call(snapshotRoute, 'GET', '/api/logistics/snapshot');
const addOrder = (c: Client, body: Record<string, unknown>) => c.call(createOrderRoute, 'POST', '/api/logistics/orders', { body });
const editOrder = (c: Client, id: string, body: Record<string, unknown>) => c.call(editOrderRoute, 'PATCH', `/api/logistics/orders/${id}`, { params: { id }, body });
const prepare = (c: Client, id: string, body: Record<string, unknown>) => c.call(prepareRoute, 'POST', `/api/logistics/orders/${id}/supplies`, { params: { id }, body });
const addTour = (c: Client, body: Record<string, unknown>) => c.call(createTourRoute, 'POST', '/api/logistics/tours', { body });
const editTour = (c: Client, id: string, body: Record<string, unknown>) => c.call(editTourRoute, 'PATCH', `/api/logistics/tours/${id}`, { params: { id }, body });
const reception = (token: string) => anon().call(receptionRoute, 'GET', `/api/logistics/reception/${token}`, { params: { token } });
const confirm = (token: string, body: Record<string, unknown>) => anon().call(confirmRoute, 'POST', `/api/logistics/reception/${token}/confirm`, { params: { token }, body });
const createReturn = (c: Client, id: string, body: Record<string, unknown>) => c.call(createReturnRoute, 'POST', `/api/logistics/orders/${id}/return`, { params: { id }, body });
const tokenOf = (path: string) => path.split('/').pop()!;
const qty = (s: { stock: { place: { id: string }; quantity: number }[] }, placeId: string) => s.stock.find((x) => x.place.id === placeId)?.quantity ?? 0;

const EAN = '6191234567897';

/** A brand with a depot, a site and 500 flyers in the depot. */
async function stocked() {
  const b = await brand();
  const depot = (await addPlace(b, { kind: 'depot', name: 'Dépôt Ben Arous' })).body;
  const site = (await addPlace(b, { kind: 'site', name: 'Hypermarché Nord' })).body;
  const made = await addSupply(b, { name: 'Flyer été', kind: 'flyer', ean: EAN, minStock: 20 });
  expect(made.status).toBe(201);
  expect((await stock(b, made.body.id, { batchId: randomUUID(), type: 'in', placeId: depot.id, quantity: 500 })).status).toBe(200);
  return { b, depot, site, flyer: made.body };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), LogisticsPlace.init(), Consumable.init(), ConsumableMove.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), LogisticsPlace.deleteMany({}), Consumable.deleteMany({}), ConsumableMove.deleteMany({}), LogisticsOrder.deleteMany({}), LogisticsTour.deleteMany({})]);
});

describe('supplies: access', () => {
  it('only a brand can manage consumables', async () => {
    const id = String(new mongoose.Types.ObjectId());
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true })).email);
      for (const res of [await supplies(c), await addSupply(c, { name: 'x', kind: 'flyer' }), await editSupply(c, id, { name: 'x' }), await stock(c, id, { batchId: randomUUID(), type: 'in', placeId: id, quantity: 1 }), await prepare(c, id, { prepared: [{ supplyId: id, quantity: 1 }] })]) {
        expect(res.status).toBe(403);
      }
    }
  });

  it('keeps unhired field staff out', async () => {
    for (const role of [Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { email: `${role}@unhired.dev` })).email);
      expect((await supplies(c)).status).toBe(403);
      expect((await addSupply(c, { name: 'x', kind: 'flyer' })).status).toBe(403);
      expect((await prepare(c, String(new mongoose.Types.ObjectId()), { prepared: [{ supplyId: String(new mongoose.Types.ObjectId()), quantity: 1 }] })).status).toBe(403);
    }
  });

  it("never shows or touches another brand's products", async () => {
    const { flyer, depot } = await stocked();
    const other = await brand('other@test.dev');
    expect((await supplies(other)).body.supplies).toEqual([]);
    expect((await editSupply(other, flyer.id, { name: 'x' })).status).toBe(404);
    expect((await stock(other, flyer.id, { batchId: randomUUID(), type: 'in', placeId: depot.id, quantity: 1 })).status).toBe(404);
    // The same barcode is fine for another brand.
    expect((await addSupply(other, { name: 'Flyer', kind: 'flyer', ean: EAN })).status).toBe(201);
  });

  it('gives a product without a barcode an in-house one, to print', async () => {
    const b = await brand();
    const made = await addSupply(b, { name: 'Goodies', kind: 'goodies' });
    expect(made.status).toBe(201);
    expect(made.body.ean).toMatch(/^2\d{12}$/);
  });
});

describe('supplies: products and stock', () => {
  it('adds a product with a checked barcode, refuses a misread one and a barcode already used', async () => {
    const { b, flyer, depot } = await stocked();
    expect(flyer).toMatchObject({ name: 'Flyer été', kind: 'flyer', ean: EAN, minStock: 20, retiredAt: null });
    expect((await addSupply(b, { name: 'x', kind: 'flyer', ean: '6191234567890' })).status).toBe(400);
    const dup = await addSupply(b, { name: 'Autre', kind: 'sample', ean: EAN });
    expect([dup.status, dup.body.code]).toEqual([409, 'EAN_TAKEN']);
    expect(qty((await supplies(b)).body.supplies[0], depot.id)).toBe(500);
  });

  it('stocks in depots only, counts anywhere, and a batch sent twice counts once', async () => {
    const { b, flyer, depot, site } = await stocked();
    expect((await stock(b, flyer.id, { batchId: randomUUID(), type: 'in', placeId: site.id, quantity: 5 })).status).toBe(400);
    const batchId = randomUUID();
    const twice = [await stock(b, flyer.id, { batchId, type: 'in', placeId: depot.id, quantity: 100 }), await stock(b, flyer.id, { batchId, type: 'in', placeId: depot.id, quantity: 100 })];
    expect(qty(twice[1].body, depot.id)).toBe(600);
    const counted = await stock(b, flyer.id, { batchId: randomUUID(), type: 'count', placeId: depot.id, quantity: 580 });
    expect(qty(counted.body, depot.id)).toBe(580);
    expect(await ConsumableMove.findOne({ type: 'count' }).lean()).toMatchObject({ delta: -20, counted: 580 });
  });

  it('retires a product: no more stock moves, still listed', async () => {
    const { b, flyer, depot } = await stocked();
    expect((await editSupply(b, flyer.id, { retired: true })).body.retiredAt).not.toBeNull();
    expect((await stock(b, flyer.id, { batchId: randomUUID(), type: 'in', placeId: depot.id, quantity: 1 })).body.code).toBe('SUPPLY_RETIRED');
    expect((await supplies(b)).body.supplies).toHaveLength(1);
  });
});

describe('supplies: counting on site by link', () => {
  it('opens its own site only, with the products to count, and a new link stops the old one', async () => {
    const { b, site, depot, flyer } = await stocked();
    expect(depot.countPath).toBeNull();
    const token = tokenOf(site.countPath);
    const page = await countPage(token);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ site: { name: 'Hypermarché Nord' }, supplies: [{ id: flyer.id, name: 'Flyer été', ean: EAN }], lastCount: null });
    expect((await countPage(`${depot.id}.${token.split('.')[1]}`)).status).toBe(404);
    const renewed = await editPlace(b, site.id, { newCountLink: true });
    expect(renewed.body.countPath).not.toBe(site.countPath);
    expect((await countPage(token)).status).toBe(404);
    expect((await countPage(tokenOf(renewed.body.countPath))).status).toBe(200);
  });

  it('saves a count once, ignores other brands products, and the forecast reads it', async () => {
    const { b, site, flyer } = await stocked();
    const other = await brand('other@test.dev');
    const foreign = (await addSupply(other, { name: 'Pas à moi', kind: 'flyer' })).body;
    const token = tokenOf(site.countPath);
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    const first = { batchId: randomUUID(), at: day(4), by: 'Amel', counts: [{ supplyId: flyer.id, counted: 300 }, { supplyId: foreign.id, counted: 9 }] };
    expect((await sendCount(token, first)).body.lastCount).toMatchObject({ by: 'Amel' });
    await sendCount(token, first); // the offline queue sends it again
    expect(await ConsumableMove.countDocuments({ placeId: site.id })).toBe(1);
    expect(await ConsumableMove.countDocuments({ consumableId: foreign.id })).toBe(0);
    await sendCount(token, { batchId: randomUUID(), at: day(2), counts: [{ supplyId: flyer.id, counted: 100 }] });

    const list = (await supplies(b)).body;
    expect(qty(list.supplies[0], site.id)).toBe(100);
    const [f] = forecastAll(list.supplies, list.moves, [], new Date().toISOString().slice(0, 10));
    expect(f).toMatchObject({ supplyId: flyer.id, placeId: site.id, perDay: 100, atRisk: true });
    expect((await snapshot(b)).body).toMatchObject({ supplies: [{ id: flyer.id }], supplyMoves: expect.any(Array) });
  });

  it('keeps an older count sent late for the record, without changing the stock', async () => {
    const { site, flyer } = await stocked();
    const token = tokenOf(site.countPath);
    await sendCount(token, { batchId: randomUUID(), counts: [{ supplyId: flyer.id, counted: 40 }] });
    await sendCount(token, { batchId: randomUUID(), at: new Date(Date.now() - 3_600_000).toISOString(), counts: [{ supplyId: flyer.id, counted: 70 }] });
    const moves = await ConsumableMove.find({ placeId: site.id }).sort({ at: 1 }).lean();
    expect(moves.map((m) => [m.counted, m.delta])).toEqual([[70, 0], [40, 40]]);
  });

  it('refuses a count dated more than a week ago', async () => {
    const { site, flyer } = await stocked();
    expect((await sendCount(tokenOf(site.countPath), { batchId: randomUUID(), at: new Date(Date.now() - 8 * 86_400_000).toISOString(), counts: [{ supplyId: flyer.id, counted: 1 }] })).status).toBe(400);
  });
});

describe('supplies: in orders, runs and receptions', () => {
  const today = () => new Date().toISOString().slice(0, 10);

  it('orders consumables only, prepares them, sends them, and counts them on arrival', async () => {
    const { b, depot, site, flyer } = await stocked();
    const other = await brand('other@test.dev');
    const foreign = (await addSupply(other, { name: 'Pas à moi', kind: 'flyer' })).body;
    const base = { siteId: site.id, depotId: depot.id, from: today(), to: today() };
    expect((await addOrder(b, { ...base, lines: [] })).status).toBe(400); // nothing asked
    expect((await addOrder(b, { ...base, lines: [], supplies: [{ supplyId: foreign.id, quantity: 5 }] })).status).toBe(400);
    const made = await addOrder(b, { ...base, lines: [], supplies: [{ supplyId: flyer.id, quantity: 200 }] });
    expect(made.status).toBe(201);
    expect(made.body.supplies).toEqual([expect.objectContaining({ id: flyer.id, name: 'Flyer été', quantity: 200, prepared: 0, received: null })]);
    const id = made.body.id;
    await editOrder(b, id, { status: 'confirmed' });

    // Set aside in the depot: part, then all (a retry with the same numbers changes nothing).
    expect((await prepare(b, id, { prepared: [{ supplyId: flyer.id, quantity: 250 }] })).status).toBe(400);
    expect((await prepare(b, id, { prepared: [{ supplyId: flyer.id, quantity: 120 }] })).body.status).toBe('preparing');
    const ready = await prepare(b, id, { prepared: [{ supplyId: flyer.id, quantity: 200 }] });
    expect(ready.body).toMatchObject({ status: 'ready', supplies: [{ prepared: 200 }] });

    // The run starts: they leave the depot's stock (once).
    const t = (await addTour(b, { date: today(), depotId: depot.id, vehicle: 'Kangoo', driverName: 'Sami', orderIds: [id] })).body;
    expect((await editTour(b, t.id, { action: 'start' })).status).toBe(200);
    expect(qty((await supplies(b)).body.supplies[0], depot.id)).toBe(300);

    // Counted on arrival: 190 of 200, an incident says 10 are missing; the site has 190.
    const token = tokenOf(ready.body.receptionPath);
    expect((await reception(token)).body.supplies).toEqual([expect.objectContaining({ id: flyer.id, prepared: 200, received: null })]);
    const done = await confirm(token, { batchId: randomUUID(), checked: [], supplies: [{ supplyId: flyer.id, counted: 190 }] });
    expect(done.status).toBe(200);
    const order = await LogisticsOrder.findById(id).lean();
    expect(order).toMatchObject({ status: 'delivered_issues', supplies: [{ received: 190 }] });
    expect(order!.incidents).toEqual([expect.objectContaining({ type: 'missing', name: 'Flyer été', quantity: 10 })]);
    const after = (await supplies(b)).body.supplies[0];
    expect([qty(after, depot.id), qty(after, site.id)]).toEqual([300, 190]);

    // What is left on site comes back with a return, and is counted at the depot.
    await sendCount(tokenOf(site.countPath), { batchId: randomUUID(), counts: [{ supplyId: flyer.id, counted: 50 }] });
    const back = await createReturn(b, id, { date: today() });
    expect(back.status).toBe(201);
    expect(back.body).toMatchObject({ kind: 'return', status: 'ready', supplies: [{ id: flyer.id, quantity: 50, prepared: 50 }] });
    await confirm(tokenOf(back.body.receptionPath), { batchId: randomUUID(), checked: [], supplies: [{ supplyId: flyer.id, counted: 50 }] });
    const end = (await supplies(b)).body.supplies[0];
    expect([qty(end, depot.id), qty(end, site.id)]).toEqual([350, 0]);
  });

  it('keeps what was set aside when the quantity changes, and asks again before the order is ready', async () => {
    const { b, depot, site, flyer } = await stocked();
    const id = (await addOrder(b, { siteId: site.id, depotId: depot.id, from: today(), to: today(), lines: [], supplies: [{ supplyId: flyer.id, quantity: 100 }] })).body.id;
    await editOrder(b, id, { status: 'confirmed' });
    expect((await prepare(b, id, { prepared: [{ supplyId: flyer.id, quantity: 100 }] })).body.status).toBe('ready');
    const more = await editOrder(b, id, { supplies: [{ supplyId: flyer.id, quantity: 150 }] });
    expect(more.body).toMatchObject({ status: 'preparing', supplies: [{ quantity: 150, prepared: 100 }] });
    expect((await editOrder(b, id, { supplies: [{ supplyId: flyer.id, quantity: 60 }] })).body).toMatchObject({ status: 'ready', supplies: [{ prepared: 60 }] });

    // Received with no run (the brand took it there): it still leaves the depot, once.
    const token = tokenOf((await editOrder(b, id, { note: 'livré par nous' })).body.receptionPath);
    const body = { batchId: randomUUID(), checked: [], supplies: [{ supplyId: flyer.id, counted: 60 }] };
    await confirm(token, body);
    await confirm(token, body);
    const after = (await supplies(b)).body.supplies[0];
    expect([qty(after, depot.id), qty(after, site.id)]).toEqual([440, 60]);
  });
});
