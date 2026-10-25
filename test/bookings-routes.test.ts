import { describe, expect, it, vi } from 'vitest';
import { GUARDED, type RouteOptions, type Access } from '@/lib/http/route';
import { Role } from '@/lib/auth/roles';
import type { Principal } from '@/lib/auth/principal';
import { respondBookingBody, counterBookingBody, createBookingBody, idParams } from '@/lib/spaces/schemas';
import { PATCH as respondHandler } from '@/app/api/bookings/[id]/respond/route';
import { PATCH as counterHandler } from '@/app/api/bookings/[id]/counter/route';
import { Booking } from '@/models/Booking';
import { Store, type StoreDoc } from '@/models/Store';
import { SpaceDayLock } from '@/models/SpaceDayLock';
import { respondToBooking, counterBooking } from '@/lib/spaces/service';
import { HttpError } from '@/lib/http/errors';
import mongoose, { Types } from 'mongoose';

describe('Bookings Route Config & Schemas (strictness, roles, validation)', () => {
  it('configures PATCH /api/bookings/[id]/respond strictly for HYPERMARKET', () => {
    const opts = (respondHandler as unknown as Record<symbol, RouteOptions<Access, unknown, unknown, unknown>>)[GUARDED];
    expect(opts).toBeDefined();
    expect(opts.access).toEqual([Role.HYPERMARKET]);
    expect(opts.params).toBe(idParams);
    expect(opts.body).toBe(respondBookingBody);
  });

  it('configures PATCH /api/bookings/[id]/counter strictly for COMPANY', () => {
    const opts = (counterHandler as unknown as Record<symbol, RouteOptions<Access, unknown, unknown, unknown>>)[GUARDED];
    expect(opts).toBeDefined();
    expect(opts.access).toEqual([Role.COMPANY]);
    expect(opts.params).toBe(idParams);
    expect(opts.body).toBe(counterBookingBody);
  });

  describe('respondBookingBody schema validation', () => {
    it('accepts valid ACCEPT, REFUSE, COUNTER, and CANCEL actions', () => {
      expect(respondBookingBody.safeParse({ action: 'ACCEPT', message: 'Validé' }).success).toBe(true);
      expect(respondBookingBody.safeParse({ action: 'REFUSE', message: 'Refusé' }).success).toBe(true);
      expect(
        respondBookingBody.safeParse({
          action: 'COUNTER',
          message: 'Nouveau tarif',
          counterDailyRate: 200,
          counterDates: { startsAt: '2026-11-01', endsAt: '2026-11-05' },
        }).success,
      ).toBe(true);
      expect(
        respondBookingBody.safeParse({
          action: 'CANCEL',
          message: 'Annulation imprévue',
          cancellationReason: 'Travaux dans le magasin',
        }).success,
      ).toBe(true);
    });

    it('rejects unknown fields (strictObject check)', () => {
      const res = respondBookingBody.safeParse({
        action: 'ACCEPT',
        message: 'Validé',
        unexpectedField: 'forbidden',
      });
      expect(res.success).toBe(false);
    });

    it('rejects malformed dates or missing message', () => {
      expect(respondBookingBody.safeParse({ action: 'ACCEPT' }).success).toBe(false);
      expect(
        respondBookingBody.safeParse({
          action: 'COUNTER',
          message: 'Test',
          counterDates: { startsAt: 'invalid-date', endsAt: '2026-11-05' },
        }).success,
      ).toBe(false);
    });
  });

  describe('counterBookingBody schema validation', () => {
    it('accepts valid ACCEPT, COUNTER, and CANCEL actions', () => {
      expect(counterBookingBody.safeParse({ action: 'ACCEPT', message: 'Offre acceptée' }).success).toBe(true);
      expect(
        counterBookingBody.safeParse({
          action: 'COUNTER',
          message: 'Contre-proposition',
          counterDailyRate: 175,
        }).success,
      ).toBe(true);
      expect(
        counterBookingBody.safeParse({
          action: 'CANCEL',
          message: 'Annulation marque',
          cancellationReason: 'Budget épuisé',
        }).success,
      ).toBe(true);
    });

    it('rejects REFUSE action (COMPANY must use CANCEL)', () => {
      const res = counterBookingBody.safeParse({
        action: 'REFUSE',
        message: 'Refus marque',
      });
      expect(res.success).toBe(false);
    });

    it('rejects unknown fields (strictObject check)', () => {
      const res = counterBookingBody.safeParse({
        action: 'ACCEPT',
        message: 'Offre acceptée',
        extraAttackPayload: true,
      });
      expect(res.success).toBe(false);
    });

    it('rejects negative or zero counterDailyRate', () => {
      expect(
        counterBookingBody.safeParse({
          action: 'COUNTER',
          message: 'Prix invalide',
          counterDailyRate: 0,
        }).success,
      ).toBe(false);
      expect(
        counterBookingBody.safeParse({
          action: 'COUNTER',
          message: 'Prix négatif',
          counterDailyRate: -50,
        }).success,
      ).toBe(false);
    });
  });

  describe('Tenant and Ownership checks in service', () => {
    it('respondToBooking throws 404 when user has no store', async () => {
      const spyStore = vi.spyOn(Store, 'findOne').mockResolvedValue(null as never);
      const user = { id: '507f1f77bcf86cd799439011', role: Role.HYPERMARKET, status: 'ACTIVE' } as unknown as Principal;

      await expect(
        respondToBooking(user, '507f1f77bcf86cd799439022', { action: 'ACCEPT', message: 'OK' }),
      ).rejects.toThrow(HttpError);

      spyStore.mockRestore();
    });

    it('respondToBooking throws 404 when booking does not belong to the user store', async () => {
      const mockStore = { _id: new Types.ObjectId('507f1f77bcf86cd799439011') } as unknown as StoreDoc;
      const spyStore = vi.spyOn(Store, 'findOne').mockResolvedValue(mockStore as never);
      const spyBooking = vi.spyOn(Booking, 'findOne').mockResolvedValue(null as never);

      const user = { id: '507f1f77bcf86cd799439033', role: Role.HYPERMARKET, status: 'ACTIVE' } as unknown as Principal;

      await expect(
        respondToBooking(user, '507f1f77bcf86cd799439022', { action: 'ACCEPT', message: 'OK' }),
      ).rejects.toThrow(HttpError);

      spyStore.mockRestore();
      spyBooking.mockRestore();
    });

    it('counterBooking throws 404 when booking does not belong to the company user', async () => {
      const spyBooking = vi.spyOn(Booking, 'findOne').mockResolvedValue(null as never);
      const user = { id: '507f1f77bcf86cd799439044', role: Role.COMPANY, status: 'ACTIVE' } as unknown as Principal;

      await expect(
        counterBooking(user, '507f1f77bcf86cd799439022', { action: 'ACCEPT', message: 'OK' }),
      ).rejects.toThrow(HttpError);

      spyBooking.mockRestore();
    });
  });
});

describe('Double Booking Concurrency Test (standalone Mongo or MONGODB_TEST_URI)', () => {
  const testUri = process.env.MONGODB_TEST_URI;

  if (!testUri) {
    it.skip('skips concurrency test when MONGODB_TEST_URI is not set', () => {
      console.log(
        '[SKIP] Concurrency test skipped: MONGODB_TEST_URI not set. Set MONGODB_TEST_URI=mongodb://... to run against MongoDB.',
      );
    });
  } else {
    it('resolves race condition: exactly 1 ACCEPTED, 1 409 conflict, day locks consistent', async () => {
      await mongoose.connect(testUri);
      await Promise.all([Booking.init(), SpaceDayLock.init()]);

      const spaceId = new Types.ObjectId();
      const storeId = new Types.ObjectId();
      const company1 = new Types.ObjectId();
      const company2 = new Types.ObjectId();
      const hyperUser = { id: String(new Types.ObjectId()), role: Role.HYPERMARKET } as unknown as Principal;

      // Mock Store.findOne so hyperUser owns storeId
      vi.spyOn(Store, 'findOne').mockResolvedValue({ _id: storeId } as never);

      // Create 2 overlapping PENDING bookings for the same space
      const startsAt = new Date(Date.UTC(2026, 11, 10));
      const endsAt = new Date(Date.UTC(2026, 11, 12)); // 3 days

      const [b1, b2] = await Promise.all([
        Booking.create({
          spaceId,
          storeId,
          companyId: company1,
          startsAt,
          endsAt,
          proposedDailyRate: 150,
          totalPrice: 450,
          activityType: 'ANIMATION',
          status: 'PENDING',
          negotiation: [{ role: 'COMPANY', message: 'Demande 1', senderId: company1, createdAt: new Date() }],
        }),
        Booking.create({
          spaceId,
          storeId,
          companyId: company2,
          startsAt,
          endsAt,
          proposedDailyRate: 160,
          totalPrice: 480,
          activityType: 'DEGUSTATION',
          status: 'PENDING',
          negotiation: [{ role: 'COMPANY', message: 'Demande 2', senderId: company2, createdAt: new Date() }],
        }),
      ]);

      // Concurrently accept both bookings using Promise.all
      const results = await Promise.allSettled([
        respondToBooking(hyperUser, String(b1._id), { action: 'ACCEPT', message: 'Accept 1' }),
        respondToBooking(hyperUser, String(b2._id), { action: 'ACCEPT', message: 'Accept 2' }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);

      const err = (rejected[0] as PromiseRejectedResult).reason;
      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(409);
      expect(err.message).toBe('Cet espace est déjà réservé sur ce créneau');

      // Verify DB locks: exactly 3 days locked for the winning booking
      const winningBooking = (fulfilled[0] as PromiseFulfilledResult<{ id: string }>).value;
      const locks = await SpaceDayLock.find({ spaceId }).sort({ day: 1 });
      expect(locks.length).toBe(3);
      for (const lock of locks) {
        expect(String(lock.bookingId)).toBe(String(winningBooking.id));
      }

      // Cleanup
      await Promise.all([
        Booking.deleteMany({ _id: { $in: [b1._id, b2._id] } }),
        SpaceDayLock.deleteMany({ spaceId }),
      ]);
      await mongoose.disconnect();
    });
  }
});


describe('Reservation calendar dates', () => {
  it('rejects impossible dates instead of rolling into the next month', () => {
    for (const date of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10']) {
      expect(createBookingBody.safeParse({
        spaceId: new Types.ObjectId().toString(),
        startsAt: date, endsAt: '2026-12-31',
        activityType: 'ANIMATION', proposedDailyRate: 120,
      }).success).toBe(false);
      for (const schema of [respondBookingBody, counterBookingBody]) {
        expect(schema.safeParse({
          action: 'COUNTER', message: 'Dates ajustées',
          counterDates: { startsAt: '2026-01-01', endsAt: date },
        }).success).toBe(false);
      }
    }
  });

  it('accepts a real leap day', () => {
    expect(createBookingBody.safeParse({
      spaceId: new Types.ObjectId().toString(),
      startsAt: '2028-02-29', endsAt: '2028-02-29',
      activityType: 'ANIMATION', proposedDailyRate: 120,
    }).success).toBe(true);
  });
});
