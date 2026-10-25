import mongoose, { Types } from 'mongoose';
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET, PUT, POST } from '@/app/api/stores/mine/layout/route';
import { GET as publicGET } from '@/app/api/marketplace/stores/[id]/layout/route';
import { GET as legacyGET } from '@/app/api/marketplace/stores/[id]/plan/route';
import { POST as book } from '@/app/api/bookings/route';
import { GET as calendarGET } from '@/app/api/bookings/calendar/route';
import { connectDb } from '@/lib/db';
import { Role } from '@/lib/auth/roles';
import { emptyLayout, makeObject } from '@/lib/layouts/schema';
import { Store } from '@/models/Store';
import { StoreLayoutModel } from '@/models/StoreLayout';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { RateLimit } from '@/models/RateLimit';
import { Booking } from '@/models/Booking';
import { SpaceZone } from '@/models/SpaceZone';
import { PromotionSpace } from '@/models/PromotionSpace';
import { SpaceOffer } from '@/models/SpaceOffer';
import { SpaceDayLock } from '@/models/SpaceDayLock';
import { Client, makeUser, PASSWORD } from './helpers';

beforeAll(async () => { await connectDb(); await Promise.all([User.init(), Store.init(), Session.init(), StoreLayoutModel.init(), SpaceDayLock.init()]); });
afterAll(() => mongoose.disconnect());
beforeEach(async () => { await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), Store.deleteMany({}), StoreLayoutModel.deleteMany({}), Booking.deleteMany({}), SpaceZone.deleteMany({}), PromotionSpace.deleteMany({}), SpaceOffer.deleteMany({}), SpaceDayLock.deleteMany({})]); });
async function signIn(email: string) { const c = new Client(); expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200); return c; }
async function fixture() {
  const owner = await makeUser(Role.HYPERMARKET);
  const company = await makeUser(Role.COMPANY);
  const store = await Store.create({ ownerId: owner._id, name: 'Test store', chain: 'Test', type: 'HYPERMARKET', address: { street: 'Test street', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: owner.email, contactPhone: '1234' });
  const zone = await SpaceZone.create({ storeId: store._id, name: 'Zone' });
  const space = await PromotionSpace.create({ storeId: store._id, zoneId: zone._id, name: 'Space', surfaceArea: 6, allowedActivities: ['ANIMATION'] });
  const offer = await SpaceOffer.create({ spaceId: space._id, storeId: store._id, title: 'Offer', pricePerDay: 100, minDurationDays: 2, isPublished: true });
  const object = { ...makeObject('stand', 'stand', 'Space'), linkedSpaceId: String(space._id) };
  const layout = { ...emptyLayout(), calibrated: true, objects: [object, { ...makeObject('restricted', 'private', 'Internal'), x: 10 }] };
  return { owner, company, store, space, offer, layout, ownerClient: await signIn(owner.email), companyClient: await signIn(company.email) };
}
describe('Digital twin permissions and business integration', () => {
  it('permits owners, forbids companies and unhired staff on every layout mutation', async () => {
    const f = await fixture();
    const applicant = await makeUser(Role.PROJECT_MANAGER);
    const staff = await signIn(applicant.email);
    for (const [handler, method, body] of [[GET, 'GET', undefined], [PUT, 'PUT', { revision: 0, layout: f.layout }], [POST, 'POST', { revision: 1 }]] as const) {
      expect((await f.companyClient.call(handler, method, '/api/stores/mine/layout', { body })).status).toBe(403);
      expect((await staff.call(handler, method, '/api/stores/mine/layout', { body })).status).toBe(403);
    }
    expect((await f.ownerClient.call(GET, 'GET', '/api/stores/mine/layout')).status).toBe(200);
  });
  it('isolates store links and rejects stale saves without overwriting drafts', async () => {
    const f = await fixture();
    const foreign = { ...f.layout, objects: [{ ...f.layout.objects[0], linkedSpaceId: String(new Types.ObjectId()) }] };
    expect((await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: foreign } })).status).toBe(400);
    const saved = await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: f.layout } });
    expect(saved.status).toBe(200);
    expect((await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: f.layout } })).status).toBe(409);
    const other = await makeUser(Role.HYPERMARKET, { email: 'other@test.dev' });
    expect((await (await signIn(other.email)).call(GET, 'GET', '/api/stores/mine/layout')).status).toBe(404);
  });
  it('requires explicit publication and keeps published data stable while drafts change', async () => {
    const f = await fixture(); const params = { id: String(f.store._id) };
    await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: f.layout } });
    expect((await f.companyClient.call(publicGET, 'GET', `/api/marketplace/stores/${f.store._id}/layout`, { params })).status).toBe(404);
    const legacy = await f.companyClient.call(legacyGET, 'GET', `/api/marketplace/stores/${f.store._id}/plan`, { params });
    expect(legacy.body.floorPlan).toBeNull();
    expect((await f.ownerClient.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 1 } })).status).toBe(200);
    await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 2, layout: { ...f.layout, width: 40 } } });
    const published = await f.companyClient.call(publicGET, 'GET', `/api/marketplace/stores/${f.store._id}/layout`, { params });
    expect(published.status).toBe(200); expect(published.body.layout.width).toBe(32);
    expect(published.body.layout.objects.map((o: { id: string }) => o.id)).toEqual(['stand']);
    expect(published.body.offers).toHaveLength(1);
    const applicant = await makeUser(Role.SALES_PROMOTER);
    expect((await (await signIn(applicant.email)).call(publicGET, 'GET', '/api/marketplace/stores/x/layout', { params })).status).toBe(403);
  });
  it('protects reserved space placements and validates booking duration and conflicts', async () => {
    const f = await fixture();
    await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: f.layout } });
    await f.ownerClient.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 1 } });
    const future = new Date(); future.setUTCDate(future.getUTCDate() + 15);
    const startsAt = future.toISOString().slice(0, 10); future.setUTCDate(future.getUTCDate() + 1); const endsAt = future.toISOString().slice(0, 10);
    const body = { spaceId: String(f.space._id), offerId: String(f.offer._id), startsAt, endsAt, proposedDailyRate: 100, activityType: 'ANIMATION' };
    expect((await f.companyClient.call(book, 'POST', '/api/bookings', { body: { ...body, endsAt: startsAt } })).status).toBe(400);
    const booking = await f.companyClient.call(book, 'POST', '/api/bookings', { body });
    expect(booking.status).toBe(201); expect(booking.body.totalPrice).toBe(200);
    await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 2, layout: { ...f.layout, objects: f.layout.objects.map(o => ({ ...o, x: o.x + 1 })) } } });
    expect((await f.ownerClient.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 3 } })).status).toBe(409);
    await Booking.updateOne({ _id: booking.body.id }, { $set: { status: 'ACCEPTED' } });
    expect((await f.companyClient.call(book, 'POST', '/api/bookings', { body })).status).toBe(409);
    const calendar = await f.companyClient.call(calendarGET, 'GET', '/api/bookings/calendar');
    expect(calendar.body[0].startsAt.slice(0, 10)).toBe(startsAt);
    expect(calendar.body[0].companyId).toBeUndefined();
  });
  it('rejects forged blueprint bytes and unconfirmed geometry', async () => {
    const f = await fixture();
    expect((await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: { ...f.layout, blueprint: { name: 'fake.png', data: 'data:image/png;base64,YQ==', pixelWidth: 1, pixelHeight: 1 } } } })).status).toBe(400);
    await f.ownerClient.call(PUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout: { ...f.layout, calibrated: false } } });
    expect((await f.ownerClient.call(POST, 'POST', '/api/stores/mine/layout', { body: { revision: 1 } })).status).toBe(400);
  });
});
