import { Types } from 'mongoose';
import { Booking, type BookingDoc } from '@/models/Booking';
import { Campaign } from '@/models/Campaign';
import { PromotionSpace } from '@/models/PromotionSpace';
import { SpaceOffer } from '@/models/SpaceOffer';
import { Store } from '@/models/Store';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { counterBooking, createBookingRequest, isSpaceAvailable, listMarketplaceOffers } from '../spaces/service';
import { ALLOWED_ACTIVITIES, type AllowedActivity, type BookingStatus as MarketplaceStatus } from '../spaces/constants';
import { dayString, toDay } from '../teams/days';
import type { Booking as CampaignBooking, Bookings, Stand, StandDirectory } from './emna-integrations';
import { CAMPAIGN_TYPES, type CampaignType, dayCount, estimatePrice, type SpaceStatus } from './types';

// Adapter: Campaigns' StandDirectory and Bookings on top of étudiant 1's marketplace (src/lib/spaces, src/models/Booking).
// Read-only use of their code: nothing in their module is changed. A "stand" here is one published offer (SpaceOffer):
// it carries the prices; its space and store give the rest.

const toActivity = (t: CampaignType) => t.toUpperCase() as AllowedActivity;
const toType = (a: AllowedActivity) => a.toLowerCase() as CampaignType;
const STATUS: Record<MarketplaceStatus, SpaceStatus> = {
  PENDING: 'pending',
  COUNTER_OFFER: 'negotiating',
  ACCEPTED: 'accepted',
  REFUSED: 'refused',
  CANCELLED: 'cancelled',
};

type Offer = { id: string; spaceId: string; storeId: string; title: string; pricePerDay: number; pricePerWeek: number | null; pricePerCampaign: number | null };
type Space = { id: string; name: string; surfaceArea: number; allowedActivities: AllowedActivity[]; photos: string[] };
type StoreView = { id: string; name: string; ownerId: string; address: { city: string }; location: { lat: number; lng: number } };

function toStand(o: Offer, sp: Space, st: StoreView): Stand {
  return {
    id: o.id,
    hypermarketId: st.ownerId,
    storeName: st.name,
    name: sp.name,
    city: st.address.city,
    location: { lat: st.location.lat, lng: st.location.lng },
    surfaceM2: sp.surfaceArea,
    allowedTypes: sp.allowedActivities.filter((a) => ALLOWED_ACTIVITIES.includes(a)).map(toType).filter((t) => CAMPAIGN_TYPES.includes(t)),
    prices: { perDay: o.pricePerDay, perWeek: o.pricePerWeek, perCampaign: o.pricePerCampaign },
    rating: null, // the marketplace has no ratings yet
    photoUrl: sp.photos[0] ?? null,
    view3dUrl: `/app/explorer?store=${st.id}`,
  };
}

/** One published offer as a stand, or null when the offer, its space or its store is gone or inactive. */
async function standOf(offerId: string): Promise<{ stand: Stand; spaceId: Types.ObjectId } | null> {
  if (!Types.ObjectId.isValid(offerId)) return null;
  const offer = await SpaceOffer.findOne({ _id: offerId, isPublished: true }).lean();
  if (!offer) return null;
  const [space, store] = await Promise.all([
    PromotionSpace.findOne({ _id: offer.spaceId, status: 'ACTIVE' }).lean(),
    Store.findOne({ _id: offer.storeId, isActive: true }).lean(),
  ]);
  if (!space || !store) return null;
  const stand = toStand(
    { id: String(offer._id), spaceId: String(offer.spaceId), storeId: String(offer.storeId), title: offer.title, pricePerDay: offer.pricePerDay, pricePerWeek: offer.pricePerWeek ?? null, pricePerCampaign: offer.pricePerCampaign ?? null },
    { id: String(space._id), name: space.name, surfaceArea: space.surfaceArea, allowedActivities: space.allowedActivities, photos: space.photos },
    { id: String(store._id), name: store.name, ownerId: String(store.ownerId), address: store.address, location: { lng: store.location.coordinates[0], lat: store.location.coordinates[1] } },
  );
  return { stand, spaceId: space._id };
}

export const realStandDirectory: StandDirectory = {
  async search(q) {
    const rows = (await listMarketplaceOffers({ city: q.city, minSurface: q.minSurfaceM2, maxPricePerDay: q.maxPricePerDay })) as unknown as (Offer & { space: Space; store: StoreView })[];
    const stands = rows
      .map((r) => ({ stand: toStand(r, r.space, r.store), spaceId: new Types.ObjectId(r.space.id) }))
      .filter(({ stand }) => (q.minRating === undefined || (stand.rating ?? 0) >= q.minRating) && (!q.type || stand.allowedTypes.includes(q.type)));
    if (!q.from || !q.to) return stands.map((s) => s.stand);
    const from = toDay(q.from);
    const to = toDay(q.to);
    const free = await Promise.all(stands.map((s) => isSpaceAvailable(s.spaceId, from, to)));
    return stands.filter((_, i) => free[i]).map((s) => s.stand);
  },
  async get(standId) {
    return (await standOf(standId))?.stand ?? null;
  },
  async isAvailable(standId, from, to) {
    const found = await standOf(standId);
    return found ? isSpaceAvailable(found.spaceId, toDay(from), toDay(to)) : false;
  },
};

function toBooking(b: Pick<BookingDoc, '_id' | 'spaceId' | 'companyId' | 'campaignId' | 'startsAt' | 'endsAt' | 'status' | 'totalPrice'>, standId: string): CampaignBooking {
  return {
    id: String(b._id),
    standId,
    campaignId: b.campaignId ? String(b.campaignId) : '',
    companyId: String(b.companyId),
    from: dayString(b.startsAt),
    to: dayString(b.endsAt),
    status: STATUS[b.status],
    agreedPrice: b.status === 'ACCEPTED' ? b.totalPrice : null,
  };
}

/** The brand's own booking in the marketplace, with the offer id Campaigns knows it by. */
async function ownBooking(company: Principal, bookingId: string) {
  if (!Types.ObjectId.isValid(bookingId)) return null;
  return bookingWhere({ _id: bookingId, companyId: new Types.ObjectId(company.id) });
}

/**
 * Server-side only: a booking by id, without a caller scope. Used right after a party (already authorised by the
 * marketplace route) changed it, to replay the change into Campaigns. Never expose it to a route directly.
 */
export async function realBookingById(bookingId: string) {
  if (!Types.ObjectId.isValid(bookingId)) return null;
  return bookingWhere({ _id: bookingId });
}

async function bookingWhere(filter: Record<string, unknown>) {
  const b = await Booking.findOne(filter).lean();
  if (!b) return null;
  const offer = await SpaceOffer.findOne({ spaceId: b.spaceId }, { _id: 1 }).sort({ isPublished: -1 }).lean();
  return toBooking(b, offer ? String(offer._id) : String(b.spaceId));
}

export const realBookings: Bookings = {
  /**
   * Asks the marketplace for the stand, with the campaign's mission type. The daily rate sent is our cheapest estimate
   * spread over the days, so the marketplace's total (days x daily rate) matches the week or campaign price.
   */
  async request(company, b) {
    const found = await standOf(b.standId);
    if (!found) throw new HttpError(404, 'Introuvable');
    const campaign = await Campaign.findById(b.campaignId, { type: 1 }).lean();
    if (!campaign) throw new HttpError(404, 'Introuvable');
    const days = dayCount(b.from, b.to);
    const total = estimatePrice(found.stand.prices, b.from, b.to) ?? found.stand.prices.perDay ?? 1;
    const created = await createBookingRequest(company, {
      offerId: found.stand.id,
      spaceId: String(found.spaceId),
      startsAt: b.from,
      endsAt: b.to,
      activityType: toActivity(campaign.type),
      proposedDailyRate: Math.max(1, Math.round((total / days) * 1000) / 1000),
      notes: 'Demande envoyée depuis une campagne',
    }).catch((e: unknown) => {
      if (e instanceof HttpError && e.code === 'SPACE_CONFLICT') throw new HttpError(409, e.message, 'STAND_UNAVAILABLE');
      throw e;
    });
    // The marketplace keeps a campaignId field for Campaigns; its request schema doesn't take it, so set it here.
    await Booking.updateOne({ _id: created.id, companyId: new Types.ObjectId(company.id) }, { $set: { campaignId: new Types.ObjectId(b.campaignId) } });
    return (await ownBooking(company, created.id))!;
  },
  async cancel(company, bookingId) {
    const current = await ownBooking(company, bookingId);
    if (!current) throw new HttpError(404, 'Introuvable');
    try {
      await counterBooking(company, bookingId, { action: 'CANCEL', message: 'Annulée par la marque depuis la campagne', cancellationReason: 'Annulée par la marque depuis la campagne' });
    } catch (e) {
      if (e instanceof HttpError && e.code === 'CONTRACT_SIGNED') throw e; // both signed: the contract binds them
      if (e instanceof HttpError && e.status < 500) throw new HttpError(409, 'Cette réservation ne peut plus être annulée ici', 'BOOKING_CLOSED');
      throw e;
    }
    return (await ownBooking(company, bookingId))!;
  },
  get: ownBooking,
  async listForCampaign(company, campaignId) {
    const rows = await Booking.find({ companyId: new Types.ObjectId(company.id), campaignId: new Types.ObjectId(campaignId) }).lean();
    return Promise.all(rows.map(async (b) => (await ownBooking(company, String(b._id)))!));
  },
};
