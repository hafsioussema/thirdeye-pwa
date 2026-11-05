import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PATCH as editSpace, DELETE as deleteSpaceRoute } from '@/app/api/spaces/[id]/route';
import { PATCH as editOffer } from '@/app/api/marketplace/offers/[id]/route';
import { GET as listOffers } from '@/app/api/marketplace/offers/route';
import { GET as listBookings, POST as requestBooking } from '@/app/api/bookings/route';
import { GET as calendarRoute } from '@/app/api/bookings/calendar/route';
import { SpaceOffer } from '@/models/SpaceOffer';
import { StoreLayoutModel } from '@/models/StoreLayout';
import { emptyLayout, makeObject } from '@/lib/layouts/schema';
import { POST as login } from '@/app/api/auth/login/route';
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
        SpaceDayLock.deleteMany({}), SpaceOffer.deleteMany({}), StoreLayoutModel.deleteMany({}),
    ]);
});
async function fixture() {
    const owner = await makeUser(Role.HYPERMARKET), company = await makeUser(Role.COMPANY), other = await makeUser(Role.HYPERMARKET, { email: "other@phase1.test" });
    const store = await Store.create({ ownerId: owner._id, name: 'Store Alpha', chain: 'Chain', type: 'HYPERMARKET', address: { street: 'Test', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: 'test@test.test', contactPhone: '1234' });
    const zone = await SpaceZone.create({ storeId: store._id, name: 'Zone' });
    const space = await PromotionSpace.create({ storeId: store._id, zoneId: zone._id, name: 'Space Alpha', surfaceArea: 6, agentCapacity: 2, allowedActivities: ['ANIMATION'] });
    const offer = await SpaceOffer.create({ storeId: store._id, spaceId: space._id, title: 'Offer Alpha', pricePerDay: 120, minDurationDays: 1 });
    return { owner, company, other, store, space, offer, c: await loginAs(owner.email) };
}
async function booking(f: Awaited<ReturnType<typeof fixture>>, status: 'PENDING' | 'ACCEPTED' | 'CANCELLED' = 'PENDING') {
    return Booking.create({ storeId: f.store._id, spaceId: f.space._id, companyId: f.company._id, startsAt: new Date('2030-12-01'), endsAt: new Date('2030-12-05'), proposedDailyRate: 120, totalPrice: 600, activityType: 'ANIMATION', status, negotiation: [] });
}
describe('Phase 1 management and privacy', () => {
    it('edits a space and preserves its attributes after reload', async () => {
        const f = await fixture();
        const r = await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { name: 'Renamed', agentCapacity: 3 } });
        expect(r.status).toBe(200);
        expect((await PromotionSpace.findById(f.space._id))?.agentCapacity).toBe(3);
    });
    it('rejects another owner and invalid dimensions', async () => {
        const f = await fixture();
        const c = await loginAs(f.other.email);
        expect((await c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { name: 'Foreign' } })).status).toBe(404);
        expect((await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { dimensions: { widthM: 0, depthM: 2 } } })).status).toBe(400);
    });
    it('blocks layout mismatch and protected booked attributes but permits name edits', async () => {
        const f = await fixture();
        const object = { ...makeObject('stand', 'linked', 'Linked'), width: 3, depth: 2, linkedSpaceId: f.space.id };
        await StoreLayoutModel.create({ storeId: f.store._id, revision: 1, draft: { ...emptyLayout(), objects: [object] }, published: null });
        expect((await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { surfaceArea: 12 } })).status).toBe(409);
        await booking(f);
        expect((await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { status: 'INACTIVE' } })).status).toBe(409);
        expect((await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { agentCapacity: 8 } })).status).toBe(409);
        expect((await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { name: 'Safe rename' } })).status).toBe(200);
    });
    it('preserves history through inactive archival and rejects historical deletion', async () => {
        const f = await fixture();
        const b = await booking(f, 'CANCELLED');
        expect((await f.c.call(deleteSpaceRoute, 'DELETE', `/api/spaces/${f.space.id}`, { params: { id: f.space.id } })).status).toBe(409);
        expect((await f.c.call(editSpace, 'PATCH', `/api/spaces/${f.space.id}`, { params: { id: f.space.id }, body: { status: 'INACTIVE' } })).status).toBe(200);
        expect(await Booking.exists({ _id: b._id })).toBeTruthy();
    });
    it('lists private offers only for the owner and enforces route roles and applicant restrictions', async () => {
        const f = await fixture();
        expect((await f.c.call(listOffers, 'GET', '/api/marketplace/offers?owned=true')).status).toBe(200);
        for (const role of [Role.COMPANY, Role.PROJECT_MANAGER]) {
            const u = await makeUser(role, { email: `${role.toLowerCase()}-restricted@phase1.test` });
            const c = await loginAs(u.email);
            expect((await c.call(editOffer, 'PATCH', `/api/marketplace/offers/${f.offer.id}`, { params: { id: f.offer.id }, body: { pricePerDay: 150 } })).status).toBe(403);
        }
        expect((await (await loginAs(f.other.email)).call(editOffer, 'PATCH', `/api/marketplace/offers/${f.offer.id}`, { params: { id: f.offer.id }, body: { pricePerDay: 150 } })).status).toBe(404);
    });
    it('edits, unpublishes and archives offers without rewriting agreed terms', async () => {
        const f = await fixture();
        const b = await booking(f, 'ACCEPTED');
        const pending = await booking(f);
        const path = `/api/marketplace/offers/${f.offer.id}`, params = { id: f.offer.id };
        expect((await f.c.call(editOffer, 'PATCH', path, { params, body: { pricePerDay: 160 } })).status).toBe(200);
        let marketplace = await f.c.call(listOffers, 'GET', '/api/marketplace/offers');
        expect((marketplace.body).find((o: {
            id: string;
        }) => o.id === f.offer.id).pricePerDay).toBe(160);
        expect((await f.c.call(editOffer, 'PATCH', path, { params, body: { isPublished: false } })).status).toBe(200);
        marketplace = await f.c.call(listOffers, 'GET', '/api/marketplace/offers');
        expect(marketplace.body).toHaveLength(0);
        expect((await f.c.call(editOffer, 'PATCH', path, { params, body: { archive: true } })).status).toBe(200);
        expect((await f.c.call(editOffer, 'PATCH', path, { params, body: { isPublished: true } })).status).toBe(409);
        const brand = await loginAs(f.company.email);
        expect((await brand.call(requestBooking, 'POST', '/api/bookings', { body: { spaceId: f.space.id, offerId: f.offer.id, startsAt: '2031-01-01', endsAt: '2031-01-03', proposedDailyRate: 160, activityType: 'ANIMATION' } })).status).toBe(404);
        expect((await Booking.findById(b._id))?.proposedDailyRate).toBe(120);
        expect((await Booking.findById(pending._id))?.status).toBe('PENDING');
    });
    it('rejects invalid prices and merged duration bounds', async () => {
        const f = await fixture();
        for (const body of [{ pricePerDay: 0 }, { minDurationDays: 10, maxDurationDays: 2 }, { pricePerWeek: -1 }, { secret: true }])
            expect((await f.c.call(editOffer, 'PATCH', `/api/marketplace/offers/${f.offer.id}`, { params: { id: f.offer.id }, body })).status).toBe(400);
    });
    it('batch resolves safe names and preserves anonymous company calendar occupancy', async () => {
        const f = await fixture();
        await booking(f);
        await booking(f, 'ACCEPTED');
        const r = await f.c.call(listBookings, 'GET', '/api/bookings');
        const data = r.body;
        expect(data[0].spaceName).toBe('Space Alpha');
        expect(data[0].storeName).toBe('Store Alpha');
        expect(data[0].companyName).toBe(f.company.name);
        expect(JSON.stringify(data)).not.toContain('passwordHash');
        const ownerDates = await (await f.c.call(calendarRoute, 'GET', `/api/bookings/calendar?spaceId=${f.space.id}`)).body;
        expect(ownerDates).toHaveLength(2);
        const c = await loginAs(f.company.email);
        const dates = await (await c.call(calendarRoute, 'GET', `/api/bookings/calendar?spaceId=${f.space.id}`)).body;
        expect(dates).toHaveLength(1);
        expect(dates[0].id).toBe('');
        expect(dates[0].status).toBe('ACCEPTED');
        await PromotionSpace.deleteOne({ _id: f.space._id });
        const missing = await (await f.c.call(listBookings, 'GET', '/api/bookings')).body;
        expect(missing[0].spaceName).toBeNull();
    });
});
