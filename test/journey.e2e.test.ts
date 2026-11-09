import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as layoutGET, PUT as layoutPUT, POST as layoutPOST } from '@/app/api/stores/mine/layout/route';
import { GET as publicLayout } from '@/app/api/marketplace/stores/[id]/layout/route';
import { GET as offersGET, POST as offersPOST } from '@/app/api/marketplace/offers/route';
import { PATCH as offerPATCH } from '@/app/api/marketplace/offers/[id]/route';
import { GET as bookingsGET, POST as bookingsPOST } from '@/app/api/bookings/route';
import { PATCH as respond } from '@/app/api/bookings/[id]/respond/route';
import { PATCH as counter } from '@/app/api/bookings/[id]/counter/route';
import { GET as calendarGET } from '@/app/api/bookings/calendar/route';
import { GET as notificationsGET } from '@/app/api/notifications/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { emptyLayout, makeObject } from '@/lib/layouts/schema';
import { publishIssues, standStatus } from '@/lib/layouts/checklist';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { RateLimit } from '@/models/RateLimit';
import { Store } from '@/models/Store';
import { StoreLayoutModel } from '@/models/StoreLayout';
import { SpaceZone } from '@/models/SpaceZone';
import { PromotionSpace } from '@/models/PromotionSpace';
import { SpaceOffer } from '@/models/SpaceOffer';
import { Booking } from '@/models/Booking';
import { SpaceDayLock } from '@/models/SpaceDayLock';
import { Client, makeUser, PASSWORD } from './helpers';

async function signIn(email: string) { const c = new Client(); expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200); return c; }
beforeAll(async () => { await connectDb(); await Promise.all([User.init(), Session.init(), Store.init(), StoreLayoutModel.init(), Booking.init(), SpaceDayLock.init()]); });
afterAll(() => mongoose.disconnect());
beforeEach(async () => { await Promise.all([User, Session, RateLimit, Store, StoreLayoutModel, SpaceZone, PromotionSpace, SpaceOffer, Booking, SpaceDayLock].map(m => (m as typeof User).deleteMany({}))); });

describe('Release journey: layout to confirmed reservation', () => {
  it('runs the full owner and company workflow with every safeguard', async () => {
    const ownerUser = await makeUser(Role.HYPERMARKET), brandUser = await makeUser(Role.COMPANY), rivalUser = await makeUser(Role.COMPANY, { email: 'rival@journey.test' }), adminUser = await makeUser(Role.ADMIN);
    const store = await Store.create({ ownerId: ownerUser._id, name: 'Journey store', chain: 'J', type: 'HYPERMARKET', address: { street: 'Rue', city: 'Sfax', postalCode: '3000', country: 'TN' }, location: { type: 'Point', coordinates: [10.7, 34.7] }, openingHours: '08:00', contactEmail: ownerUser.email, contactPhone: '1' });
    const zone = await SpaceZone.create({ storeId: store._id, name: 'Entrée' });
    const space = await PromotionSpace.create({ storeId: store._id, zoneId: zone._id, name: 'Stand entrée', surfaceArea: 6, allowedActivities: ['ANIMATION'] });
    const [owner, brand, rival, admin] = await Promise.all([ownerUser, brandUser, rivalUser, adminUser].map(u => signIn(u.email)));
    const spaceId = String(space._id), params = { id: String(store._id) };

    // 1-5: blueprint reference, calibration, stand linked to the commercial space, publish.
    const blueprint = { name: 'plan-prive.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', pixelWidth: 1, pixelHeight: 1 };
    const stand = { ...makeObject('stand', 'stand-1', 'Stand entrée'), width: 3, depth: 2, linkedSpaceId: spaceId };
    const layout = { ...emptyLayout(), blueprint, calibrated: true, objects: [stand, { ...makeObject('restricted', 'reserve', 'Réserve'), x: 10 }] };
    expect((await owner.call(layoutPUT, 'PUT', '/api/stores/mine/layout', { body: { revision: 0, layout } })).status).toBe(200);
    const spaces = [{ id: spaceId, status: 'ACTIVE', surfaceArea: 6 }];
    expect(publishIssues(layout, { spaces, offers: [] }).map(i => [i.code, i.blocking])).toEqual([['standNoOffer', false]]);
    expect((await owner.call(layoutPOST, 'POST', '/api/stores/mine/layout', { body: { revision: 1 } })).status).toBe(200);

    // 6: offer created and published; Phase 3 status follows.
    const offer = await owner.call(offersPOST, 'POST', '/api/marketplace/offers', { body: { spaceId, title: 'Animation entrée', pricePerDay: 150, minDurationDays: 1, restrictions: [], isPublished: true } });
    expect(offer.status).toBe(201);
    expect(standStatus(stand, spaces, (await owner.call(offersGET, 'GET', '/api/marketplace/offers?owned=true')).body)).toBe('published');

    // Private blueprint and restricted objects stay hidden from companies.
    const seen = await brand.call(publicLayout, 'GET', `/api/marketplace/stores/${store._id}/layout`, { params });
    expect(seen.status).toBe(200);
    expect(JSON.stringify(seen.body)).not.toContain('plan-prive');
    expect(seen.body.layout.objects.map((o: { id: string }) => o.id)).toEqual(['stand-1']);

    // 7: marketplace filters.
    const found = await brand.call(offersGET, 'GET', '/api/marketplace/offers?city=Sfax&minSurface=5&maxPricePerDay=200&page=1');
    expect(found.body.items.map((o: { id: string }) => o.id)).toEqual([offer.body.id]);
    expect((await brand.call(offersGET, 'GET', '/api/marketplace/offers?city=Sfax&maxPricePerDay=100&page=1')).body.items).toEqual([]);

    // 8-9: availability, request, owner notification.
    expect((await brand.call(calendarGET, 'GET', `/api/bookings/calendar?spaceId=${spaceId}`)).body).toEqual([]);
    const request = await brand.call(bookingsPOST, 'POST', '/api/bookings', { body: { spaceId, offerId: offer.body.id, startsAt: '2031-04-01', endsAt: '2031-04-03', proposedDailyRate: 150, activityType: 'ANIMATION' } });
    expect(request.status).toBe(201);
    const bookingId = request.body.id, path = `/api/bookings/${bookingId}`, bp = { id: bookingId };
    const inbox = await owner.call(notificationsGET, 'GET', '/api/notifications');
    expect(inbox.body.map((n: { kind: string }) => n.kind)).toEqual(['created']);
    expect((await brand.call(notificationsGET, 'GET', '/api/notifications')).body).toEqual([]);

    // Admin and the company cannot act for the owner.
    expect((await admin.call(respond, 'PATCH', `${path}/respond`, { params: bp, body: { action: 'ACCEPT', message: 'x' } })).status).toBe(403);
    expect((await brand.call(respond, 'PATCH', `${path}/respond`, { params: bp, body: { action: 'ACCEPT', message: 'x' } })).status).toBe(403);
    expect((await rival.call(counter, 'PATCH', `${path}/counter`, { params: bp, body: { action: 'CANCEL', message: 'x' } })).status).toBe(404);

    // 10-12: owner counters, company accepts, confirmed with inclusive total.
    expect((await owner.call(respond, 'PATCH', `${path}/respond`, { params: bp, body: { action: 'COUNTER', message: 'Tarif week-end', counterDailyRate: 170 } })).status).toBe(200);
    const accepted = await brand.call(counter, 'PATCH', `${path}/counter`, { params: bp, body: { action: 'ACCEPT', message: 'Accepté' } });
    expect(accepted.status).toBe(200);
    expect([accepted.body.status, accepted.body.totalPrice]).toEqual(['ACCEPTED', 510]);
    expect((await brand.call(notificationsGET, 'GET', '/api/notifications')).body.map((n: { kind: string }) => n.kind)).toEqual(['COUNTER']);
    expect((await owner.call(notificationsGET, 'GET', '/api/notifications')).body.map((n: { kind: string }) => n.kind).sort()).toEqual(['ACCEPT', 'created']);

    // 13: calendar shows the confirmed days to companies, anonymously.
    const calendar = (await rival.call(calendarGET, 'GET', `/api/bookings/calendar?spaceId=${spaceId}`)).body;
    expect(calendar).toHaveLength(1);
    expect(JSON.stringify(calendar)).not.toContain(String(brandUser._id));

    // 14: an overlapping request cannot be accepted.
    const overlap = await rival.call(bookingsPOST, 'POST', '/api/bookings', { body: { spaceId, startsAt: '2031-04-03', endsAt: '2031-04-05', proposedDailyRate: 150, activityType: 'ANIMATION' } });
    expect(overlap.status).toBe(409);
    const forced = await Booking.create({ storeId: store._id, spaceId: space._id, companyId: rivalUser._id, startsAt: new Date('2031-04-02'), endsAt: new Date('2031-04-04'), proposedDailyRate: 150, totalPrice: 450, activityType: 'ANIMATION', status: 'PENDING', negotiation: [{ senderId: rivalUser._id, role: 'COMPANY', message: 'x', createdAt: new Date() }] });
    expect((await owner.call(respond, 'PATCH', `/api/bookings/${forced._id}/respond`, { params: { id: String(forced._id) }, body: { action: 'ACCEPT', message: 'x' } })).status).toBe(409);
    expect(await SpaceDayLock.countDocuments({ spaceId: space._id })).toBe(3);

    // 15: the booked stand cannot move in a published layout.
    const current = (await owner.call(layoutGET, 'GET', '/api/stores/mine/layout')).body;
    expect(current.protectedSpaceIds).toEqual([spaceId]);
    const moved = { ...current.draft, objects: current.draft.objects.map((o: { id: string; x: number }) => o.id === 'stand-1' ? { ...o, x: o.x + 1 } : o) };
    expect(publishIssues(moved, { spaces, published: current.published, protectedSpaceIds: current.protectedSpaceIds }).some(i => i.code === 'reserved' && i.blocking)).toBe(true);
    expect((await owner.call(layoutPUT, 'PUT', '/api/stores/mine/layout', { body: { revision: current.revision, layout: moved } })).status).toBe(200);
    expect((await owner.call(layoutPOST, 'POST', '/api/stores/mine/layout', { body: { revision: current.revision + 1 } })).body.code).toBe('RESERVED_SPACE_CHANGED');

    // 16: archiving the offer keeps the agreed booking intact.
    expect((await owner.call(offerPATCH, 'PATCH', `/api/marketplace/offers/${offer.body.id}`, { params: { id: offer.body.id }, body: { archive: true } })).status).toBe(200);
    const history = (await brand.call(bookingsGET, 'GET', '/api/bookings')).body;
    const kept = (Array.isArray(history) ? history : history.items).find((b: { id: string }) => b.id === bookingId);
    expect([kept.status, kept.totalPrice, kept.proposedDailyRate]).toEqual(['ACCEPTED', 510, 170]);
    expect((await brand.call(offersGET, 'GET', '/api/marketplace/offers?city=Sfax&page=1')).body.items).toEqual([]);
  });
});
