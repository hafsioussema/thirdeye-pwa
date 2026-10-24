import { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { sampleStands } from '../sample';
import { dayString, toDay } from '../teams/days';
import { SampleBooking, type SampleBookingDoc } from '@/models/SampleBooking';
import type { Booking, Bookings, Stand, StandDirectory } from './emna-integrations';
import { estimatePrice, OPEN_SPACE_STATUSES } from './types';

// TEMPORARY stand-in for étudiant 1's marketplace, behind the same interfaces (see marketplace.ts).
// Delete this file, src/models/SampleBooking.ts and sampleStands once the real marketplace is bound.

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Stand ids with an open booking overlapping the period. */
async function takenStands(from: string, to: string, standIds?: string[]): Promise<Set<string>> {
  const rows = await SampleBooking.find(
    { status: { $in: OPEN_SPACE_STATUSES }, from: { $lte: toDay(to) }, to: { $gte: toDay(from) }, ...(standIds && { standId: { $in: standIds } }) },
    { standId: 1 },
  ).lean();
  return new Set(rows.map((r) => r.standId));
}

export const sampleStandDirectory: StandDirectory = {
  async search(q) {
    const found = sampleStands.filter(
      (s) =>
        (!q.city || fold(s.city).includes(fold(q.city))) &&
        (q.maxPricePerDay === undefined || (s.prices.perDay !== null && s.prices.perDay <= q.maxPricePerDay)) &&
        (q.minSurfaceM2 === undefined || s.surfaceM2 >= q.minSurfaceM2) &&
        (q.minRating === undefined || (s.rating ?? 0) >= q.minRating) &&
        (!q.type || s.allowedTypes.includes(q.type)),
    );
    if (!q.from || !q.to) return found;
    const taken = await takenStands(q.from, q.to);
    return found.filter((s) => !taken.has(s.id));
  },
  async get(standId) {
    return sampleStands.find((s) => s.id === standId) ?? null;
  },
  async isAvailable(standId, from, to) {
    return !(await takenStands(from, to, [standId])).has(standId);
  },
};

function toBooking(b: SampleBookingDoc): Booking {
  return {
    id: String(b._id),
    standId: b.standId,
    campaignId: String(b.campaignId),
    companyId: String(b.companyId),
    from: dayString(b.from),
    to: dayString(b.to),
    status: b.status,
    agreedPrice: b.agreedPrice ?? null,
  };
}

const own = (company: Principal, bookingId: string) => ({ _id: bookingId, companyId: new Types.ObjectId(company.id) });

export const sampleBookings: Bookings = {
  async request(company, b) {
    if (!sampleStands.some((s) => s.id === b.standId)) throw new HttpError(404, 'Not Found');
    if (!(await sampleStandDirectory.isAvailable(b.standId, b.from, b.to))) {
      throw new HttpError(409, 'Stand is already booked on this period', 'STAND_UNAVAILABLE');
    }
    const row = await SampleBooking.create({
      standId: b.standId,
      campaignId: b.campaignId,
      companyId: company.id,
      from: toDay(b.from),
      to: toDay(b.to),
      status: 'pending',
    });
    return toBooking(row.toObject());
  },
  async cancel(company, bookingId) {
    const row = await SampleBooking.findOneAndUpdate(
      { ...own(company, bookingId), status: { $in: OPEN_SPACE_STATUSES } },
      { $set: { status: 'cancelled' } },
      { new: true },
    ).lean();
    if (row) return toBooking(row);
    if (await SampleBooking.exists(own(company, bookingId))) throw new HttpError(409, 'Booking is already closed', 'BOOKING_CLOSED');
    throw new HttpError(404, 'Not Found');
  },
  async get(company, bookingId) {
    const row = await SampleBooking.findOne(own(company, bookingId)).lean();
    return row ? toBooking(row) : null;
  },
  async listForCampaign(company, campaignId) {
    const rows = await SampleBooking.find({ companyId: new Types.ObjectId(company.id), campaignId: new Types.ObjectId(campaignId) }).lean();
    return rows.map(toBooking);
  },
};

/**
 * What the hypermarket does in the real marketplace: accept (at our estimated price) or refuse a pending booking.
 * Lets the brand try the whole flow on sample data. The caller then fires the matching BookingEvents.
 */
export async function decideSampleBooking(company: Principal, bookingId: string, decision: 'accepted' | 'refused'): Promise<Booking> {
  const current = await SampleBooking.findOne({ ...own(company, bookingId), status: { $in: ['pending', 'negotiating'] } }).lean();
  if (!current) throw new HttpError(409, 'Booking is not waiting for an answer', 'BOOKING_CLOSED');
  const stand = sampleStands.find((s) => s.id === current.standId) as Stand;
  const agreedPrice = decision === 'accepted' ? estimatePrice(stand.prices, dayString(current.from), dayString(current.to)) : null;
  const row = await SampleBooking.findOneAndUpdate(
    { _id: current._id, status: current.status },
    { $set: { status: decision, agreedPrice } },
    { new: true },
  ).lean();
  if (!row) throw new HttpError(409, 'Booking is not waiting for an answer', 'BOOKING_CLOSED');
  return toBooking(row);
}
