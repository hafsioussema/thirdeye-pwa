import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { PATCH as respondRoute } from '@/app/api/bookings/[id]/respond/route';
import { PATCH as counterRoute } from '@/app/api/bookings/[id]/counter/route';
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

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([
    User.init(),
    Session.init(),
    Store.init(),
    SpaceZone.init(),
    PromotionSpace.init(),
    Booking.init(),
    SpaceDayLock.init(),
  ]);
});

afterAll(() => mongoose.disconnect());

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Session.deleteMany({}),
    RateLimit.deleteMany({}),
    Store.deleteMany({}),
    SpaceZone.deleteMany({}),
    PromotionSpace.deleteMany({}),
    Booking.deleteMany({}),
    SpaceDayLock.deleteMany({}),
  ]);
});

describe('Bookings E2E: Role access, negotiation turns & concurrency', () => {
  it('enforces role access: only HYPERMARKET can respond, only COMPANY can counter', async () => {
    const mallUser = await makeUser(Role.HYPERMARKET);
    const brandUser = await makeUser(Role.COMPANY);
    const adminUser = await makeUser(Role.ADMIN);

    const mallClient = await loginAs(mallUser.email);
    const brandClient = await loginAs(brandUser.email);
    const adminClient = await loginAs(adminUser.email);

    const dummyId = new Types.ObjectId().toString();

    // 1. /api/bookings/:id/respond
    // HYPERMARKET allowed (404 because dummyId doesn't exist, but NOT 403)
    const mallRespond = await mallClient.call(respondRoute, 'PATCH', `/api/bookings/${dummyId}/respond`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK' },
    });
    expect(mallRespond.status).not.toBe(403);

    // COMPANY forbidden on respond
    const brandRespond = await brandClient.call(respondRoute, 'PATCH', `/api/bookings/${dummyId}/respond`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK' },
    });
    expect(brandRespond.status).toBe(403);

    // ADMIN forbidden on respond
    const adminRespond = await adminClient.call(respondRoute, 'PATCH', `/api/bookings/${dummyId}/respond`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK' },
    });
    expect(adminRespond.status).toBe(403);

    // 2. /api/bookings/:id/counter
    // COMPANY allowed (not 403)
    const brandCounter = await brandClient.call(counterRoute, 'PATCH', `/api/bookings/${dummyId}/counter`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK' },
    });
    expect(brandCounter.status).not.toBe(403);

    // HYPERMARKET forbidden on counter
    const mallCounter = await mallClient.call(counterRoute, 'PATCH', `/api/bookings/${dummyId}/counter`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK' },
    });
    expect(mallCounter.status).toBe(403);

    // ADMIN forbidden on counter
    const adminCounter = await adminClient.call(counterRoute, 'PATCH', `/api/bookings/${dummyId}/counter`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK' },
    });
    expect(adminCounter.status).toBe(403);
  });

  it('rejects unknown fields on respond and counter bodies (z.strictObject)', async () => {
    const mallUser = await makeUser(Role.HYPERMARKET);
    const brandUser = await makeUser(Role.COMPANY);
    const mallClient = await loginAs(mallUser.email);
    const brandClient = await loginAs(brandUser.email);

    const dummyId = new Types.ObjectId().toString();

    const badRespond = await mallClient.call(respondRoute, 'PATCH', `/api/bookings/${dummyId}/respond`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK', hackerField: 'injected' },
    });
    expect(badRespond.status).toBe(400);

    const badCounter = await brandClient.call(counterRoute, 'PATCH', `/api/bookings/${dummyId}/counter`, {
      params: { id: dummyId },
      body: { action: 'ACCEPT', message: 'OK', hackerField: 'injected' },
    });
    expect(badCounter.status).toBe(400);
  });

  it('prevents double booking race on standalone MongoDB with atomic SpaceDayLock', async () => {
    const mallUser = await makeUser(Role.HYPERMARKET);
    const brand1 = await makeUser(Role.COMPANY);
    const brand2 = await makeUser(Role.COMPANY, { email: 'second-brand@test.dev' });

    const store = await Store.create({
      name: 'Carrefour Test Store',
      chain: 'Carrefour', type: 'HYPERMARKET',
      location: { type: 'Point', coordinates: [10.18, 36.8] },
      openingHours: '08:00 - 22:00',
      contactEmail: mallUser.email, contactPhone: '1234',
      ownerId: mallUser._id,
      address: { street: 'Av Habib Bourguiba', city: 'Tunis', postalCode: '1000' },
    });

    const zone = await SpaceZone.create({
      storeId: store._id,
      name: 'Allée centrale',
      color: '#3b82f6',
    });

    const space = await PromotionSpace.create({
      storeId: store._id,
      zoneId: zone._id,
      name: 'Stand Allée Centrale A',
      surfaceArea: 10,
      status: 'ACTIVE',
      allowedActivities: ['ANIMATION'],
    });

    const startsAt = new Date(Date.UTC(2026, 11, 20));
    const endsAt = new Date(Date.UTC(2026, 11, 22)); // 3 days

    const [b1, b2] = await Promise.all([
      Booking.create({
        spaceId: space._id,
        storeId: store._id,
        companyId: brand1._id,
        startsAt,
        endsAt,
        proposedDailyRate: 150,
        totalPrice: 450,
        activityType: 'ANIMATION',
        status: 'PENDING',
        negotiation: [{ senderId: brand1._id, role: 'COMPANY', message: 'Brand 1', createdAt: new Date() }],
      }),
      Booking.create({
        spaceId: space._id,
        storeId: store._id,
        companyId: brand2._id,
        startsAt,
        endsAt,
        proposedDailyRate: 150,
        totalPrice: 450,
        activityType: 'ANIMATION',
        status: 'PENDING',
        negotiation: [{ senderId: brand2._id, role: 'COMPANY', message: 'Brand 2', createdAt: new Date() }],
      }),
    ]);

    const mallClient = await loginAs(mallUser.email);

    // Concurrent accept by hypermarket on both bookings
    const [res1, res2] = await Promise.all([
      mallClient.call(respondRoute, 'PATCH', `/api/bookings/${b1._id}/respond`, {
        params: { id: String(b1._id) },
        body: { action: 'ACCEPT', message: 'Confirmed 1' },
      }),
      mallClient.call(respondRoute, 'PATCH', `/api/bookings/${b2._id}/respond`, {
        params: { id: String(b2._id) },
        body: { action: 'ACCEPT', message: 'Confirmed 2' },
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winnerId = res1.status === 200 ? b1._id : b2._id;
    const loserId = res1.status === 200 ? b2._id : b1._id;

    // Verify winner is ACCEPTED
    const updatedWinner = await Booking.findById(winnerId);
    expect(updatedWinner?.status).toBe('ACCEPTED');

    // Verify loser is unchanged (still PENDING)
    const updatedLoser = await Booking.findById(loserId);
    expect(updatedLoser?.status).toBe('PENDING');

    // Verify day locks count in DB: exactly 3 days for the winning booking only
    const locks = await SpaceDayLock.find({ spaceId: space._id });
    expect(locks.length).toBe(3);
    for (const lock of locks) {
      expect(String(lock.bookingId)).toBe(String(winnerId));
    }
  });
});
