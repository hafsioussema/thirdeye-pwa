import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { PATCH as respond } from '@/app/api/bookings/[id]/respond/route';
import { PATCH as counter } from '@/app/api/bookings/[id]/counter/route';
import { POST as requestBooking } from '@/app/api/bookings/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { RateLimit } from '@/models/RateLimit';
import { Store } from '@/models/Store';
import { SpaceZone } from '@/models/SpaceZone';
import { PromotionSpace } from '@/models/PromotionSpace';
import { Booking } from '@/models/Booking';
import { SpaceDayLock } from '@/models/SpaceDayLock';
import { Client, makeUser, PASSWORD } from './helpers';

async function signIn(email: string) { const c = new Client(); expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200); return c; }
beforeAll(async () => { await connectDb(); await Promise.all([User.init(), Session.init(), Booking.init(), SpaceDayLock.init()]); await Booking.syncIndexes(); });
afterAll(() => mongoose.disconnect());
beforeEach(async () => { await Promise.all([User, Session, RateLimit, Store, SpaceZone, PromotionSpace, Booking, SpaceDayLock].map(m => (m as typeof User).deleteMany({}))); });

async function fixture() {
  const owner = await makeUser(Role.HYPERMARKET), company = await makeUser(Role.COMPANY);
  const store = await Store.create({ ownerId: owner._id, name: 'Race store', chain: 'C', type: 'HYPERMARKET', address: { street: 'R', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: owner.email, contactPhone: '1' });
  const zone = await SpaceZone.create({ storeId: store._id, name: 'Z' });
  const space = await PromotionSpace.create({ storeId: store._id, zoneId: zone._id, name: 'S', surfaceArea: 6, allowedActivities: ['ANIMATION'] });
  const booking = await Booking.create({ storeId: store._id, spaceId: space._id, companyId: company._id, startsAt: new Date('2031-03-10'), endsAt: new Date('2031-03-12'), proposedDailyRate: 100, totalPrice: 300, activityType: 'ANIMATION', status: 'PENDING', negotiation: [{ senderId: company._id, role: 'COMPANY', message: 'init', proposedDailyRate: 100, createdAt: new Date() }] });
  return { space, booking, path: `/api/bookings/${booking._id}`, params: { id: String(booking._id) }, ownerClient: await signIn(owner.email), companyClient: await signIn(company.email) };
}
async function state(id: unknown) {
  const b = (await Booking.findById(id))!;
  return { b, locks: await SpaceDayLock.countDocuments({ bookingId: b._id }), allLocks: await SpaceDayLock.countDocuments({}) };
}

describe('Phase 4 same-booking races', () => {
  it('accepts the same booking once and keeps its day locks', async () => {
    const f = await fixture();
    const results = await Promise.all([0, 1, 2].map(() => f.ownerClient.call(respond, 'PATCH', `${f.path}/respond`, { params: f.params, body: { message: 'ok', action: 'ACCEPT' } })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409, 409]);
    const s = await state(f.booking._id);
    expect(s.b.status).toBe('ACCEPTED');
    expect(s.b.negotiation).toHaveLength(2);
    expect(s.locks).toBe(3);
  });
  it('lets only one of a competing accept and counter win, with consistent locks', async () => {
    const f = await fixture();
    const [accept, counterOffer] = await Promise.all([
      f.ownerClient.call(respond, 'PATCH', `${f.path}/respond`, { params: f.params, body: { message: 'ok', action: 'ACCEPT' } }),
      f.ownerClient.call(respond, 'PATCH', `${f.path}/respond`, { params: f.params, body: { message: 'ok', action: 'COUNTER', counterDailyRate: 140 } }),
    ]);
    expect([accept.status, counterOffer.status].sort()).toEqual([200, 409]);
    const s = await state(f.booking._id);
    expect(s.b.negotiation).toHaveLength(2);
    if (s.b.status === 'ACCEPTED') { expect(s.locks).toBe(3); expect(s.b.proposedDailyRate).toBe(100); }
    else { expect(s.b.status).toBe('COUNTER_OFFER'); expect(s.allLocks).toBe(0); expect(s.b.totalPrice).toBe(420); }
  });
  it('never leaves an accepted booking unlocked or a cancelled one locked', async () => {
    const f = await fixture();
    const [accept, cancel] = await Promise.all([
      f.ownerClient.call(respond, 'PATCH', `${f.path}/respond`, { params: f.params, body: { message: 'ok', action: 'ACCEPT' } }),
      f.companyClient.call(counter, 'PATCH', `${f.path}/counter`, { params: f.params, body: { message: 'ok', action: 'CANCEL', cancellationReason: 'Plus besoin' } }),
    ]);
    expect([accept.status, cancel.status].sort()).toEqual([200, 409]);
    const s = await state(f.booking._id);
    expect(s.b.negotiation).toHaveLength(2);
    if (s.b.status === 'ACCEPTED') expect(s.locks).toBe(3);
    else { expect(s.b.status).toBe('CANCELLED'); expect(s.allLocks).toBe(0); }
  });
  it('rejects a stale action replayed after the other party moved', async () => {
    const f = await fixture();
    expect((await f.ownerClient.call(respond, 'PATCH', `${f.path}/respond`, { params: f.params, body: { message: 'ok', action: 'COUNTER', counterDailyRate: 120 } })).status).toBe(200);
    expect((await f.ownerClient.call(respond, 'PATCH', `${f.path}/respond`, { params: f.params, body: { message: 'ok', action: 'ACCEPT' } })).status).toBe(409);
    expect((await f.companyClient.call(counter, 'PATCH', `${f.path}/counter`, { params: f.params, body: { message: 'ok', action: 'ACCEPT' } })).status).toBe(200);
    const replay = await f.companyClient.call(counter, 'PATCH', `${f.path}/counter`, { params: f.params, body: { message: 'ok', action: 'ACCEPT' } });
    expect([400, 409]).toContain(replay.status);
    const s = await state(f.booking._id);
    expect(s.b.status).toBe('ACCEPTED'); expect(s.b.totalPrice).toBe(360); expect(s.locks).toBe(3); expect(s.b.negotiation).toHaveLength(3);
  });
  it('rejects a repeated booking request instead of creating a duplicate', async () => {
    const f = await fixture();
    const body = { spaceId: String(f.space._id), startsAt: '2031-05-01', endsAt: '2031-05-03', proposedDailyRate: 100, activityType: 'ANIMATION' };
    const send = (b = body) => f.companyClient.call(requestBooking, 'POST', '/api/bookings', { body: b });
    expect((await send()).status).toBe(201);
    const retry = await send();
    expect(retry.status).toBe(409); expect(retry.body.code).toBe('DUPLICATE_REQUEST');
    expect((await send({ ...body, startsAt: '2031-05-02', endsAt: '2031-05-06' })).status).toBe(409);
    expect((await send({ ...body, startsAt: '2031-06-01', endsAt: '2031-06-02' })).status).toBe(201);
    expect(await Booking.countDocuments({ spaceId: f.space._id, startsAt: { $gte: new Date('2031-05-01') } })).toBe(2);
  });
  it('creates one request when the same request arrives several times at once', async () => {
    const f = await fixture();
    const body = { spaceId: String(f.space._id), startsAt: '2031-07-01', endsAt: '2031-07-02', proposedDailyRate: 100, activityType: 'ANIMATION' };
    const results = await Promise.all(Array.from({ length: 5 }, () => f.companyClient.call(requestBooking, 'POST', '/api/bookings', { body })));
    expect(results.map(r => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(results.filter(r => r.status === 409).every(r => r.body.code === 'DUPLICATE_REQUEST' || r.body.code === 'SPACE_CONFLICT')).toBe(true);
    expect(await Booking.countDocuments({ spaceId: f.space._id, startsAt: new Date('2031-07-01') })).toBe(1);
  });
});
