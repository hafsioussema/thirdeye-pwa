import mongoose, { type Types } from 'mongoose';
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET, PUT, POST } from '@/app/api/stores/mine/layout/route';
import { GET as offersGET } from '@/app/api/marketplace/offers/route';
import { connectDb } from '@/lib/db';
import { Role } from '@/lib/auth/roles';
import { emptyLayout, makeObject } from '@/lib/layouts/schema';
import { publishIssues, standStatus } from '@/lib/layouts/checklist';
import { Store } from '@/models/Store';
import { StoreLayoutModel } from '@/models/StoreLayout';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { RateLimit } from '@/models/RateLimit';
import { Booking } from '@/models/Booking';
import { SpaceZone } from '@/models/SpaceZone';
import { PromotionSpace } from '@/models/PromotionSpace';
import { SpaceOffer } from '@/models/SpaceOffer';
import { Client, makeUser, PASSWORD } from './helpers';

beforeAll(async () => { await connectDb(); await Promise.all([User.init(), Store.init(), Session.init(), StoreLayoutModel.init()]); });
afterAll(() => mongoose.disconnect());
beforeEach(async () => { await Promise.all([User, Session, RateLimit, Store, StoreLayoutModel, Booking, SpaceZone, PromotionSpace, SpaceOffer].map(model => (model as typeof User).deleteMany({}))); });
async function signIn(email: string) { const c = new Client(); expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200); return c; }
async function storeFor(email?: string) {
  const owner = await makeUser(Role.HYPERMARKET, email ? { email } : {});
  const store = await Store.create({ ownerId: owner._id, name: `Store ${email ?? 'main'}`, chain: 'Test', type: 'HYPERMARKET', address: { street: 'Rue', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: owner.email, contactPhone: '1234' });
  const zone = await SpaceZone.create({ storeId: store._id, name: 'Zone' });
  const space = await PromotionSpace.create({ storeId: store._id, zoneId: zone._id, name: 'Stand A', surfaceArea: 6, allowedActivities: ['ANIMATION'] });
  return { owner, store, space, client: await signIn(owner.email) };
}
const booking = (store: { _id: Types.ObjectId }, space: { _id: Types.ObjectId }, companyId: Types.ObjectId) => ({ storeId: store._id, spaceId: space._id, companyId, startsAt: new Date('2030-12-01'), endsAt: new Date('2030-12-05'), proposedDailyRate: 120, totalPrice: 600, activityType: 'ANIMATION' as const, negotiation: [], status: 'PENDING' as const });

describe('Phase 3 studio commercial integration', () => {
  it('resolves stand status from the owner offers and never another store', async () => {
    const a = await storeFor(), b = await storeFor('b@phase3.test');
    await SpaceOffer.create({ storeId: b.store._id, spaceId: b.space._id, title: 'Foreign', pricePerDay: 90, minDurationDays: 1, isPublished: true });
    const linked = { ...makeObject('stand', 's', 'Stand A'), width: 3, depth: 2, linkedSpaceId: String(a.space._id) };
    const spaces = [{ id: String(a.space._id), status: 'ACTIVE', surfaceArea: 6 }];
    const owned = async () => (await a.client.call(offersGET, 'GET', '/api/marketplace/offers?owned=true')).body;
    expect(standStatus(linked, spaces, await owned())).toBe('noOffer');
    const offer = await SpaceOffer.create({ storeId: a.store._id, spaceId: a.space._id, title: 'Own', pricePerDay: 90, minDurationDays: 1, isPublished: false });
    expect(standStatus(linked, spaces, await owned())).toBe('unpublished');
    await SpaceOffer.updateOne({ _id: offer._id }, { isPublished: true });
    expect(standStatus(linked, spaces, await owned())).toBe('published');
    await SpaceOffer.updateOne({ _id: offer._id }, { archivedAt: new Date() });
    expect(standStatus(linked, spaces, await owned())).toBe('noOffer');
  });
  it('exposes only this store reserved spaces and the checklist matches the server refusal', async () => {
    const a = await storeFor(), b = await storeFor('b@phase3.test');
    const company = await makeUser(Role.COMPANY);
    await Booking.create(booking(a.store, a.space, company._id));
    await Booking.create(booking(b.store, b.space, company._id));
    const stand = { ...makeObject('stand', 's', 'Stand A'), width: 3, depth: 2, linkedSpaceId: String(a.space._id) };
    const layout = { ...emptyLayout(), calibrated: true, objects: [stand] };
    const read = await a.client.call(GET, 'GET', '/api/stores/mine/layout');
    expect(read.body.protectedSpaceIds).toEqual([String(a.space._id)]);
    const spaces = [{ id: String(a.space._id), status: 'ACTIVE', surfaceArea: 6 }];
    // Never published: a reserved space cannot be placed for the first time.
    expect(publishIssues(layout, { spaces, published: read.body.published, protectedSpaceIds: read.body.protectedSpaceIds }).filter(i => i.blocking).map(i => i.code)).toEqual(['reserved']);
    expect((await a.client.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout } })).status).toBe(200);
    const refused = await a.client.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 1 } });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('RESERVED_SPACE_CHANGED');
  });
  it('publishes when the checklist has no blocking issue and forbids other roles', async () => {
    const a = await storeFor();
    const layout = { ...emptyLayout(), calibrated: true, objects: [{ ...makeObject('stand', 's', 'Stand A'), width: 3, depth: 2, linkedSpaceId: String(a.space._id) }] };
    expect(publishIssues(layout, { spaces: [{ id: String(a.space._id), status: 'ACTIVE', surfaceArea: 6 }] }).filter(i => i.blocking)).toEqual([]);
    expect((await a.client.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout } })).status).toBe(200);
    const published = await a.client.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 1 } });
    expect(published.status).toBe(200);
    const wrongArea = { ...layout, objects: [{ ...layout.objects[0], width: 4 }] };
    expect((await a.client.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 2, layout: wrongArea } })).status).toBe(200);
    expect((await a.client.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 3 } })).status).toBe(400);
    for (const role of [Role.COMPANY, Role.PROJECT_MANAGER] as const) {
      const user = await signIn((await makeUser(role)).email);
      expect((await user.call(GET, 'GET', '/api/stores/mine/layout')).status).toBe(403);
      expect((await user.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 3, layout } })).status).toBe(403);
    }
  });
});
