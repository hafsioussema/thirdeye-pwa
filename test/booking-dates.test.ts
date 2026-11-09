import { describe, expect, it } from 'vitest';
import { isoBookingDay, validProposedDates } from '../src/lib/spaces/booking-dates';

describe('booking dates from legacy negotiation records', () => {
  it('ignores empty, partial and invalid date proposals', () => {
    for (const dates of [undefined, null, {}, { startsAt: '2026-11-02' },
      { startsAt: 'invalid', endsAt: '2026-11-03' },
      { startsAt: new Date(NaN), endsAt: new Date() }]) {
      expect(validProposedDates(dates)).toBeNull();
    }
  });

  it('preserves complete proposals and compares their UTC calendar days', () => {
    const dates = { startsAt: '2026-11-02T12:00:00Z', endsAt: new Date('2026-11-03') };
    expect(validProposedDates(dates)).toBe(dates);
    expect(isoBookingDay(dates.startsAt)).toBe('2026-11-02');
    expect(isoBookingDay(dates.endsAt)).toBe('2026-11-03');
  });

  it('never serializes invalid dates or treats missing dates as the epoch', () => {
    for (const value of [null, undefined, '', 'invalid', new Date(NaN)]) {
      expect(isoBookingDay(value)).toBe('');
    }
  });
});

// Mongoose creates an empty nested proposedDates object on rate-only messages.
it('serializes a Mongoose rate-only message without a date proposal', async () => {
  const { Booking, toPublicBooking } = await import('../src/models/Booking');
  const { Types } = await import('mongoose');
  const booking = new Booking({
    negotiation: [{ senderId: new Types.ObjectId(), role: 'COMPANY', message: 'Offer', proposedDailyRate: 50 }],
  });
  expect(toPublicBooking(booking).negotiation[0].proposedDates).toBeNull();
});


it('copies Mongoose proposed dates into a plain object for client props', async () => {
  const { Booking, toPublicBooking } = await import('../src/models/Booking');
  const { Types } = await import('mongoose');
  const startsAt = new Date('2026-11-02');
  const endsAt = new Date('2026-11-03');
  const booking = new Booking({
    negotiation: [{ senderId: new Types.ObjectId(), role: 'COMPANY', message: 'Dates', proposedDates: { startsAt, endsAt } }],
  });
  const dates = toPublicBooking(booking).negotiation[0].proposedDates!;
  expect(dates).toEqual({ startsAt, endsAt });
  expect(Object.getPrototypeOf(dates)).toBe(Object.prototype);
  expect('toJSON' in dates).toBe(false);
  expect(dates).not.toBe(booking.negotiation[0].proposedDates);
});
