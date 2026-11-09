import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as moveRoute } from '@/app/api/logistics/assets/moves/route';
import { POST as createAssetsRoute } from '@/app/api/logistics/assets/route';
import { POST as pickRoute } from '@/app/api/logistics/orders/[id]/pick/route';
import { POST as createReturnRoute } from '@/app/api/logistics/orders/[id]/return/route';
import { PATCH as editOrderRoute } from '@/app/api/logistics/orders/[id]/route';
import { POST as createOrderRoute } from '@/app/api/logistics/orders/route';
import { POST as createPlaceRoute } from '@/app/api/logistics/places/route';
import { POST as confirmRoute } from '@/app/api/logistics/reception/[token]/confirm/route';
import { PATCH as editRepairRoute } from '@/app/api/logistics/repairs/[id]/route';
import { GET as repairsRoute } from '@/app/api/logistics/repairs/route';
import { PATCH as editTourRoute } from '@/app/api/logistics/tours/[id]/route';
import { POST as createTourRoute } from '@/app/api/logistics/tours/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { listOrders } from '@/lib/logistics/orders';
import { costsForCampaign } from '@/lib/logistics/public';
import { asCompany } from '@/lib/logistics/tours';
import { Asset } from '@/models/Asset';
import { AssetEvent } from '@/models/AssetEvent';
import { AssetRepair } from '@/models/AssetRepair';
import { Campaign } from '@/models/Campaign';
import { LogisticsOrder } from '@/models/LogisticsOrder';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { LogisticsTour } from '@/models/LogisticsTour';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function brand(email: string) {
  const user = await makeUser(Role.COMPANY, { email });
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return { c, id: String(user._id) };
}
const anon = () => new Client();
const post = (c: Client, route: typeof createOrderRoute, path: string, body: unknown, params?: Record<string, string>) => c.call(route, 'POST', path, { body, ...(params && { params }) });
const patch = (c: Client, route: typeof editOrderRoute, path: string, id: string, body: unknown) => c.call(route, 'PATCH', path, { params: { id }, body });
const tokenOf = (path: string) => path.split('/').pop()!;
const today = () => new Date().toISOString().slice(0, 10);

/** A campaign of this brand (module 2's model, as a test fixture only). */
const campaign = async (companyId: string, name = 'Lancement été') => String((await Campaign.create({
  companyId, createdBy: companyId, name, client: 'Marque', type: 'animation', budget: 5000, startsAt: new Date(), endsAt: new Date(Date.now() + 10 * 86_400_000),
}))._id);

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), LogisticsPlace.init(), Asset.init(), AssetEvent.init(), LogisticsOrder.init(), LogisticsTour.init(), AssetRepair.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User, Session, RateLimit, LogisticsPlace, Asset, AssetEvent, LogisticsOrder, LogisticsTour, AssetRepair, Campaign].map((m) => (m as typeof User).deleteMany({})));
});

describe('logistics costs of a campaign (for module 2)', () => {
  it('ties an order to its own campaign only, and a return carries it', async () => {
    const { c, id } = await brand('company@test.dev');
    const other = await brand('other@test.dev');
    const mine = await campaign(id);
    const theirs = await campaign(other.id);
    const depot = (await post(c, createPlaceRoute, '/api/logistics/places', { kind: 'depot', name: 'Dépôt' })).body;
    const site = (await post(c, createPlaceRoute, '/api/logistics/places', { kind: 'site', name: 'Carrefour La Marsa' })).body;
    const base = { siteId: site.id, depotId: depot.id, from: today(), to: today(), lines: [{ category: 'rollup', quantity: 1 }] };
    expect((await post(c, createOrderRoute, '/api/logistics/orders', { ...base, campaignId: theirs })).status).toBe(400);
    const made = await post(c, createOrderRoute, '/api/logistics/orders', { ...base, campaignId: mine });
    expect(made.body.campaignId).toBe(mine);
    // Set, corrected or removed afterwards.
    const free = (await post(c, createOrderRoute, '/api/logistics/orders', base)).body;
    expect((await patch(c, editOrderRoute, `/api/logistics/orders/${free.id}`, free.id, { campaignId: mine })).body.campaignId).toBe(mine);
    // Module 2 lists a campaign's orders with listOrders(..., { campaignId }); another brand's call gets none.
    expect((await listOrders(asCompany(id), { campaignId: mine })).map((o) => o.id).sort()).toEqual([made.body.id, free.id].sort());
    expect(await listOrders(asCompany(other.id), { campaignId: mine })).toEqual([]);
    expect(await listOrders(asCompany(id), { campaignId: 'nope' })).toEqual([]);
    expect((await patch(c, editOrderRoute, `/api/logistics/orders/${free.id}`, free.id, { campaignId: null })).body.campaignId).toBeNull();
    await Campaign.updateOne({ _id: mine }, { $set: { archivedAt: new Date() } });
    expect((await patch(c, editOrderRoute, `/api/logistics/orders/${free.id}`, free.id, { campaignId: mine })).status).toBe(400);
  });

  it('gives transport once the run is done (split to the cent), losses while lost, repairs of its returns', async () => {
    const { c, id } = await brand('company@test.dev');
    const mine = await campaign(id);
    const depot = (await post(c, createPlaceRoute, '/api/logistics/places', { kind: 'depot', name: 'Dépôt' })).body;
    const site = (await post(c, createPlaceRoute, '/api/logistics/places', { kind: 'site', name: 'Carrefour La Marsa' })).body;
    const codes: string[] = (await post(c, createAssetsRoute, '/api/logistics/assets', { name: 'Roll-up', category: 'rollup', quantity: 3, placeId: depot.id, valueCents: 25000 })).body.map((a: { code: string }) => a.code);
    const order = async (n: number, campaignId?: string) => {
      const o = (await post(c, createOrderRoute, '/api/logistics/orders', { siteId: site.id, depotId: depot.id, from: today(), to: today(), lines: [{ category: 'rollup', quantity: n }], ...(campaignId && { campaignId }) })).body;
      await patch(c, editOrderRoute, `/api/logistics/orders/${o.id}`, o.id, { status: 'confirmed' });
      return o;
    };
    const o1 = await order(2, mine);
    const o2 = await order(1);
    const picked1 = (await post(c, pickRoute, `/api/logistics/orders/${o1.id}/pick`, { codes: codes.slice(0, 2), batchId: randomUUID() }, { id: o1.id })).body.order;
    const ready = (await post(c, pickRoute, `/api/logistics/orders/${o2.id}/pick`, { codes: [codes[2]], batchId: randomUUID() }, { id: o2.id })).body.order;
    expect(ready.status).toBe('ready');

    const tour = (await post(c, createTourRoute, '/api/logistics/tours', { date: today(), depotId: depot.id, vehicle: 'Kangoo', driverName: 'Sami', orderIds: [o1.id, o2.id] })).body;
    await patch(c, editTourRoute, `/api/logistics/tours/${tour.id}`, tour.id, { action: 'start', costCents: 10001 });
    expect(await costsForCampaign(id, mine)).toEqual([]); // the run is not finished
    const shares = (await LogisticsOrder.find({ _id: { $in: [o1.id, o2.id] } }).lean()).map((o) => o.costCents!);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(10001); // 50.01 + 50.00, nothing lost to rounding
    await patch(c, editTourRoute, `/api/logistics/tours/${tour.id}`, tour.id, { action: 'finish' });
    const o1Share = (await LogisticsOrder.findById(o1.id).lean())!.costCents!;
    expect(await costsForCampaign(id, mine)).toEqual([{ id: `order:${o1.id}`, category: 'logistique', label: 'Transport, Carrefour La Marsa', amount: o1Share / 100, spentOn: today() }]);

    // One roll-up missing at the reception, then declared lost: its value counts, until it is found again.
    await anon().call(confirmRoute, 'POST', '/x', { params: { token: tokenOf(picked1.receptionPath) }, body: { batchId: randomUUID(), checked: [codes[0]] } });
    await c.call(moveRoute, 'POST', '/api/logistics/assets/moves', { body: { codes: [codes[1]], to: { status: 'lost' } } });
    const lostId = String((await Asset.findOne({ code: codes[1] }).lean())!._id);
    expect((await costsForCampaign(id, mine)).find((x) => x.id === `loss:${lostId}`)).toMatchObject({ category: 'materiel', amount: 250, label: `Perte, Roll-up (${codes[1]})` });
    await c.call(moveRoute, 'POST', '/api/logistics/assets/moves', { body: { codes: [codes[1]], to: { status: 'depot', placeId: depot.id } } });
    expect((await costsForCampaign(id, mine)).some((x) => x.id.startsWith('loss:'))).toBe(false);

    // The return of what is on site carries the campaign; damaged at the depot, its repair counts once it has a cost.
    const back = (await post(c, createReturnRoute, `/api/logistics/orders/${o1.id}/return`, { date: today() }, { id: o1.id })).body;
    expect(back.campaignId).toBe(mine);
    await anon().call(confirmRoute, 'POST', '/x', { params: { token: tokenOf(back.receptionPath) }, body: { batchId: randomUUID(), checked: [codes[0]], damaged: [{ code: codes[0], note: 'Pied cassé' }] } });
    const file = (await c.call(repairsRoute, 'GET', '/api/logistics/repairs')).body[0];
    expect((await costsForCampaign(id, mine)).some((x) => x.id.startsWith('repair:'))).toBe(false); // no cost yet
    await c.call(editRepairRoute, 'PATCH', `/api/logistics/repairs/${file.id}`, { params: { id: file.id }, body: { costCents: 4000 } });
    expect((await costsForCampaign(id, mine)).find((x) => x.id === `repair:${file.id}`)).toMatchObject({ category: 'materiel', amount: 40, label: `Réparation, Roll-up (${codes[0]})`, spentOn: today() });

    // Another brand, or a campaign id that is not one: nothing.
    const other = await brand('other@test.dev');
    expect(await costsForCampaign(other.id, mine)).toEqual([]);
    expect(await costsForCampaign(id, 'nope')).toEqual([]);
  });
});
