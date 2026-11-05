import { StoreLayoutModel } from '@/models/StoreLayout';
import { layoutSchema } from '@/lib/layouts/schema';
import { publicLayout, toFloorPlan } from '@/lib/layouts/geometry';
import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
import { Store, toPublicStore } from '@/models/Store';
import { SpaceZone, toPublicSpaceZone } from '@/models/SpaceZone';
import { PromotionSpace, toPublicPromotionSpace } from '@/models/PromotionSpace';
import { SpaceOffer, toPublicSpaceOffer } from '@/models/SpaceOffer';
import { Booking, toPublicBooking } from '@/models/Booking';
import { CampaignContract } from '@/models/CampaignContract';
import { SpaceDayLock, getDaysListUtc } from '@/models/SpaceDayLock';
import { transitionBooking, BookingTransitionError } from './booking-machine';
import type {
  counterBookingBody,
  createBookingBody,
  createOfferBody,
  createSpaceBody,
  createZoneBody,
  respondBookingBody,
  updateSpaceBody,
  updateStoreBody,
} from './schemas';
import { CARREFOUR_FLOOR_PLAN, type FloorPlan } from './floor-plan';
import { getStandDimensions } from './stand-geometry';
import { z } from 'zod';

function parseUtcMidnight(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

function daysInclusive(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

// ==========================================
// STORE
// ==========================================
export async function getOrCreateStoreForUser(user: Principal) {
  let store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) {
    if (user.role === 'HYPERMARKET') {
      store = await Store.create({
        name: `${user.email.split('@')[0]} Hypermarket`,
        chain: 'Indépendant',
        type: 'HYPERMARKET',
        ownerId: new Types.ObjectId(user.id),
        address: {
          street: 'Avenue Principale',
          city: 'Tunis',
          postalCode: '1000',
          country: 'Tunisie',
        },
        location: {
          type: 'Point',
          coordinates: [10.1815, 36.8065], // Tunis center
        },
        openingHours: '08:00 - 22:00, 7j/7',
        photos: [],
        contactEmail: user.email,
        contactPhone: '+216 71 000 000',
        isActive: true,
      });
    } else if (user.role === 'ADMIN') {
      throw new HttpError(404, 'Magasin introuvable pour cet administrateur');
    } else {
      throw new HttpError(403, 'Seul un hypermarché peut posséder un magasin');
    }
  }
  return toPublicStore(store);
}

export async function updateStore(user: Principal, input: z.infer<typeof updateStoreBody>) {
  const store = await Store.findOneAndUpdate(
    { ownerId: new Types.ObjectId(user.id) },
    {
      $set: {
        name: input.name,
        chain: input.chain,
        type: input.type,
        address: input.address,
        location: {
          type: 'Point',
          coordinates: [input.location.lng, input.location.lat],
        },
        openingHours: input.openingHours,
        photos: input.photos,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
      },
    },
    { returnDocument: 'after', upsert: true },
  );
  return toPublicStore(store);
}

export async function listStores(filter: { city?: string } = {}) {
  const query: Record<string, unknown> = { isActive: true };
  if (filter.city) {
    query['address.city'] = new RegExp(filter.city, 'i');
  }
  const stores = await Store.find(query).sort({ name: 1 });
  return stores.map(store => ({ ...toPublicStore(store), floorPlan: null }));
}

export async function getStoreFloorPlan(user: Principal): Promise<FloorPlan> {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store || !store.floorPlan) {
    return CARREFOUR_FLOOR_PLAN;
  }
  return store.floorPlan as unknown as FloorPlan;
}

export async function updateStoreFloorPlan(user: Principal, plan: FloorPlan): Promise<FloorPlan> {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store profile not found');
  store.floorPlan = plan;
  await store.save();
  return store.floorPlan as unknown as FloorPlan;
}

// ==========================================
// ZONES
// ==========================================
export async function listZonesForStore(user: Principal) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) return [];
  const zones = await SpaceZone.find({ storeId: store._id }).sort({ order: 1, name: 1 });
  return zones.map(toPublicSpaceZone);
}

export async function createZone(user: Principal, input: z.infer<typeof createZoneBody>) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store profile not found. Please create your store profile first.');
  const zone = await SpaceZone.create({
    storeId: store._id,
    name: input.name,
    description: input.description,
    color: input.color,
    order: input.order,
  });
  return toPublicSpaceZone(zone);
}

// ==========================================
// PROMOTION SPACES
// ==========================================
export async function listSpacesForStore(user: Principal) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) return [];
  const spaces = await PromotionSpace.find({ storeId: store._id }).sort({ createdAt: -1 });
  return spaces.map(toPublicPromotionSpace);
}

export async function createSpace(user: Principal, input: z.infer<typeof createSpaceBody>) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store profile not found');

  const zone = await SpaceZone.findOne({
    _id: new Types.ObjectId(input.zoneId),
    storeId: store._id,
  });
  if (!zone) throw new HttpError(404, 'Space zone not found in your store');

  const space = await PromotionSpace.create({
    storeId: store._id,
    zoneId: zone._id,
    name: input.name,
    surfaceArea: input.surfaceArea,
    agentCapacity: input.agentCapacity,
    allowedActivities: input.allowedActivities,
    equipmentProvided: input.equipmentProvided,
    photos: input.photos,
    locationDetails: input.locationDetails,
    floorSpot: input.floorSpot,
    dimensions: input.dimensions,
    status: 'ACTIVE',
  });
  return toPublicPromotionSpace(space);
}

export async function updateSpace(user: Principal, id: string, input: z.infer<typeof updateSpaceBody>) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store profile not found');

  const space = await PromotionSpace.findOne({
    _id: new Types.ObjectId(id),
    storeId: store._id,
  });
  if (!space) throw new HttpError(404, 'Promotion space not found');

  if (input.floorSpot !== undefined || input.dimensions !== undefined || input.surfaceArea !== undefined || (input.status !== undefined && input.status !== space.status)) {
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const protectedBooking = await Booking.exists({ spaceId: space._id, status: { $in: ['ACCEPTED', 'PENDING', 'COUNTER_OFFER'] }, endsAt: { $gte: today } });
    if (protectedBooking) throw new HttpError(409, 'Cet espace possède une réservation en cours. Réconciliez les réservations avant de modifier sa géométrie ou son statut.', 'RESERVED_SPACE_CHANGED');
  }

  if (input.name !== undefined) space.name = input.name;
  if (input.surfaceArea !== undefined) space.surfaceArea = input.surfaceArea;
  if (input.agentCapacity !== undefined) space.agentCapacity = input.agentCapacity;
  if (input.allowedActivities !== undefined) space.allowedActivities = input.allowedActivities;
  if (input.equipmentProvided !== undefined) space.equipmentProvided = input.equipmentProvided;
  if (input.photos !== undefined) space.photos = input.photos;
  if (input.locationDetails !== undefined) space.locationDetails = input.locationDetails;
  if (input.floorSpot !== undefined) space.floorSpot = input.floorSpot;
  if (input.dimensions !== undefined) space.dimensions = input.dimensions;
  if (input.status !== undefined) space.status = input.status;
  if (input.zoneId !== undefined) {
    const zone = await SpaceZone.findOne({ _id: new Types.ObjectId(input.zoneId), storeId: store._id });
    if (!zone) throw new HttpError(404, 'Zone not found');
    space.zoneId = zone._id;
  }

  await space.save();
  return toPublicPromotionSpace(space);
}

export async function deleteSpace(user: Principal, id: string) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store not found');

  const space = await PromotionSpace.findOne({
    _id: new Types.ObjectId(id),
    storeId: store._id,
  });
  if (!space) throw new HttpError(404, 'Space not found');

  // Check active bookings
  const activeBookings = await Booking.countDocuments({
    spaceId: space._id,
    status: { $in: ['ACCEPTED', 'PENDING', 'COUNTER_OFFER'] },
    endsAt: { $gte: new Date() },
  });
  if (activeBookings > 0) {
    throw new HttpError(400, 'Impossible de supprimer un espace ayant des réservations en cours ou à venir');
  }

  await PromotionSpace.deleteOne({ _id: space._id });
  await SpaceOffer.deleteMany({ spaceId: space._id });
  return { success: true };
}

// ==========================================
// OFFERS & MARKETPLACE
// ==========================================
export async function createOffer(user: Principal, input: z.infer<typeof createOfferBody>) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store not found');

  const space = await PromotionSpace.findOne({
    _id: new Types.ObjectId(input.spaceId),
    storeId: store._id,
  });
  if (!space) throw new HttpError(404, 'Space not found in your store');

  const offer = await SpaceOffer.create({
    spaceId: space._id,
    storeId: store._id,
    title: input.title,
    description: input.description,
    pricePerDay: input.pricePerDay,
    pricePerWeek: input.pricePerWeek,
    pricePerCampaign: input.pricePerCampaign,
    minDurationDays: input.minDurationDays,
    maxDurationDays: input.maxDurationDays,
    restrictions: input.restrictions,
    isPublished: input.isPublished,
  });
  return toPublicSpaceOffer(offer);
}

export async function listMarketplaceOffers(filters?: {
  city?: string;
  minSurface?: number;
  maxPricePerDay?: number;
}) {
  const offerQuery: Record<string, unknown> = { isPublished: true };
  if (filters?.maxPricePerDay) {
    offerQuery.pricePerDay = { $lte: filters.maxPricePerDay };
  }

  const offers = await SpaceOffer.find(offerQuery).sort({ pricePerDay: 1 }).limit(100);
  const spaceIds = offers.map((o) => o.spaceId);
  const storeIds = offers.map((o) => o.storeId);

  const [spaces, stores] = await Promise.all([
    PromotionSpace.find({ _id: { $in: spaceIds }, status: 'ACTIVE' }),
    Store.find({ _id: { $in: storeIds }, isActive: true }),
  ]);

  const spaceMap = new Map(spaces.map((s) => [String(s._id), toPublicPromotionSpace(s)]));
  const storeMap = new Map(stores.map((s) => [String(s._id), { ...toPublicStore(s), floorPlan: null }]));

  return offers
    .map((o) => {
      const sp = spaceMap.get(String(o.spaceId));
      const st = storeMap.get(String(o.storeId));
      if (!sp || !st) return null;
      if (filters?.city && !st.address.city.toLowerCase().includes(filters.city.toLowerCase())) {
        return null;
      }
      if (filters?.minSurface && sp.surfaceArea < filters.minSurface) {
        return null;
      }
      return {
        ...toPublicSpaceOffer(o),
        space: sp,
        store: st,
      };
    })
    .filter(Boolean);
}

// ==========================================
// BOOKINGS & CONFLICTS
// ==========================================
async function acquireSpaceDayLocks(
  spaceId: Types.ObjectId,
  bookingId: Types.ObjectId,
  startsAt: Date,
  endsAt: Date,
): Promise<void> {
  const days = getDaysListUtc(startsAt, endsAt);
  const docs = days.map((day) => ({
    spaceId,
    day,
    bookingId,
  }));

  try {
    await SpaceDayLock.insertMany(docs, { ordered: false });
  } catch (err: unknown) {
    const isDuplicateKey =
      (typeof err === 'object' && err !== null && 'code' in err && (err as { code: unknown }).code === 11000) ||
      (typeof err === 'object' &&
        err !== null &&
        'writeErrors' in err &&
        Array.isArray((err as { writeErrors: Array<{ code: number }> }).writeErrors) &&
        (err as { writeErrors: Array<{ code: number }> }).writeErrors.some((e) => e.code === 11000));

    if (isDuplicateKey) {
      // Rollback any day locks inserted by this booking attempt
      await SpaceDayLock.deleteMany({ bookingId });
      throw new HttpError(409, 'Cet espace est déjà réservé sur ce créneau', 'SPACE_CONFLICT');
    }
    throw err;
  }
}

async function releaseSpaceDayLocks(bookingId: Types.ObjectId): Promise<void> {
  await SpaceDayLock.deleteMany({ bookingId });
}

export async function isSpaceAvailable(
  spaceId: Types.ObjectId,
  startsAt: Date,
  endsAt: Date,
  excludeBookingId?: Types.ObjectId,
) {
  const days = getDaysListUtc(startsAt, endsAt);
  const lockQuery: Record<string, unknown> = {
    spaceId,
    day: { $in: days },
  };
  if (excludeBookingId) {
    lockQuery.bookingId = { $ne: excludeBookingId };
  }
  const existingLock = await SpaceDayLock.findOne(lockQuery);
  if (existingLock) return false;

  const query: Record<string, unknown> = {
    spaceId,
    status: 'ACCEPTED',
    $or: [{ startsAt: { $lte: endsAt }, endsAt: { $gte: startsAt } }],
  };
  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }
  const conflict = await Booking.findOne(query);
  return !conflict;
}

export async function createBookingRequest(user: Principal, input: z.infer<typeof createBookingBody>) {
  const startsAt = parseUtcMidnight(input.startsAt);
  const endsAt = parseUtcMidnight(input.endsAt);

  if (startsAt > endsAt) {
    throw new HttpError(400, 'La date de début doit être antérieure à la date de fin');
  }

  const space = await PromotionSpace.findById(new Types.ObjectId(input.spaceId));
  if (!space || space.status !== 'ACTIVE') {
    throw new HttpError(404, 'Espace promotionnel indisponible ou introuvable');
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (startsAt < today) {
    throw new HttpError(400, 'La réservation ne peut pas commencer dans le passé');
  }
  if (!space.allowedActivities.includes(input.activityType)) {
    throw new HttpError(400, 'Cette activité n’est pas autorisée pour cet espace');
  }
  const store = await Store.findOne({ _id: space.storeId, isActive: true });
  if (!store) throw new HttpError(404, 'Magasin indisponible');

  const available = await isSpaceAvailable(space._id, startsAt, endsAt);
  if (!available) {
    throw new HttpError(409, 'Cet espace est déjà réservé sur cette période', 'SPACE_CONFLICT');
  }

  const days = daysInclusive(startsAt, endsAt);
  if (input.offerId) {
    const offer = await SpaceOffer.findOne({ $and: [{ spaceId: space._id, storeId: space.storeId, isPublished: true }, { _id: new Types.ObjectId(input.offerId) }] });
    if (!offer) throw new HttpError(404, 'Offre introuvable');
    if (days < offer.minDurationDays || (offer.maxDurationDays && days > offer.maxDurationDays)) throw new HttpError(400, 'La durée ne respecte pas les conditions de cette offre');
  }
  const totalPrice = days * input.proposedDailyRate;

  const booking = await Booking.create({
    spaceId: space._id,
    storeId: space.storeId,
    companyId: new Types.ObjectId(user.id),
    startsAt,
    endsAt,
    proposedDailyRate: input.proposedDailyRate,
    totalPrice,
    activityType: input.activityType,
    status: 'PENDING',
    notes: input.notes,
    customization: input.customization,
    negotiation: [
      {
        senderId: new Types.ObjectId(user.id),
        role: 'COMPANY',
        message: input.notes || 'Demande initiale de réservation',
        proposedDailyRate: input.proposedDailyRate,
        proposedDates: { startsAt, endsAt },
        createdAt: new Date(),
      },
    ],
  });

  return toPublicBooking(booking);
}

/**
 * A stand contract both parties signed binds them: its booking can't simply be cancelled any more, by either side
 * (Campaigns cancels through counterBooking too). 409 `CONTRACT_SIGNED`.
 */
async function assertNoSignedContract(bookingId: Types.ObjectId) {
  const signed = await CampaignContract.exists({ bookingId: String(bookingId), brandSignedAt: { $ne: null }, hypermarketSignedAt: { $ne: null } });
  if (signed) throw new HttpError(409, 'Le contrat de ce stand est signé par les deux parties : la réservation ne peut plus être annulée.', 'CONTRACT_SIGNED');
}

export async function respondToBooking(
  user: Principal,
  bookingId: string,
  input: z.infer<typeof respondBookingBody>,
) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Store not found');

  const booking = await Booking.findOne({
    _id: new Types.ObjectId(bookingId),
    storeId: store._id,
  });
  if (!booking) throw new HttpError(404, 'Demande de réservation introuvable');

  const counterDates = input.counterDates
    ? {
        startsAt: parseUtcMidnight(input.counterDates.startsAt),
        endsAt: parseUtcMidnight(input.counterDates.endsAt),
      }
    : undefined;

  let transition;
  try {
    transition = transitionBooking(booking, input.action, 'HYPERMARKET', {
      message: input.message,
      counterDailyRate: input.counterDailyRate,
      counterDates,
      cancellationReason: input.cancellationReason,
    });
  } catch (err) {
    if (err instanceof BookingTransitionError) {
      throw new HttpError(err.statusCode, err.message, err.code);
    }
    throw err;
  }

  if (transition.nextStatus === 'ACCEPTED') {
    const available = await isSpaceAvailable(booking.spaceId, transition.startsAt, transition.endsAt, booking._id);
    if (!available) {
      throw new HttpError(409, 'Cet espace est déjà réservé sur ce créneau', 'SPACE_CONFLICT');
    }
    await acquireSpaceDayLocks(booking.spaceId, booking._id, transition.startsAt, transition.endsAt);
  } else if (booking.status === 'ACCEPTED' && transition.nextStatus === 'CANCELLED') {
    await assertNoSignedContract(booking._id);
    await releaseSpaceDayLocks(booking._id);
  }

  booking.status = transition.nextStatus;
  booking.startsAt = transition.startsAt;
  booking.endsAt = transition.endsAt;
  booking.proposedDailyRate = transition.proposedDailyRate;
  booking.totalPrice = transition.totalPrice;
  if (transition.cancellationReason) {
    booking.cancellationReason = transition.cancellationReason;
  }

  booking.negotiation.push({
    senderId: new Types.ObjectId(user.id),
    role: 'HYPERMARKET',
    message: input.message,
    proposedDailyRate: input.counterDailyRate,
    proposedDates: counterDates,
    createdAt: new Date(),
  });

  await booking.save();
  return toPublicBooking(booking);
}

export async function counterBooking(
  user: Principal,
  bookingId: string,
  input: z.infer<typeof counterBookingBody>,
) {
  const booking = await Booking.findOne({
    _id: new Types.ObjectId(bookingId),
    companyId: new Types.ObjectId(user.id),
  });
  if (!booking) throw new HttpError(404, 'Demande de réservation introuvable');

  const counterDates = input.counterDates
    ? {
        startsAt: parseUtcMidnight(input.counterDates.startsAt),
        endsAt: parseUtcMidnight(input.counterDates.endsAt),
      }
    : undefined;

  let transition;
  try {
    transition = transitionBooking(booking, input.action, 'COMPANY', {
      message: input.message,
      counterDailyRate: input.counterDailyRate,
      counterDates,
      cancellationReason: input.cancellationReason,
    });
  } catch (err) {
    if (err instanceof BookingTransitionError) {
      throw new HttpError(err.statusCode, err.message, err.code);
    }
    throw err;
  }

  if (transition.nextStatus === 'ACCEPTED') {
    const available = await isSpaceAvailable(booking.spaceId, transition.startsAt, transition.endsAt, booking._id);
    if (!available) {
      throw new HttpError(409, 'Cet espace est déjà réservé sur ce créneau', 'SPACE_CONFLICT');
    }
    await acquireSpaceDayLocks(booking.spaceId, booking._id, transition.startsAt, transition.endsAt);
  } else if (booking.status === 'ACCEPTED' && transition.nextStatus === 'CANCELLED') {
    await assertNoSignedContract(booking._id);
    await releaseSpaceDayLocks(booking._id);
  }

  booking.status = transition.nextStatus;
  booking.startsAt = transition.startsAt;
  booking.endsAt = transition.endsAt;
  booking.proposedDailyRate = transition.proposedDailyRate;
  booking.totalPrice = transition.totalPrice;
  if (transition.cancellationReason) {
    booking.cancellationReason = transition.cancellationReason;
  }

  booking.negotiation.push({
    senderId: new Types.ObjectId(user.id),
    role: 'COMPANY',
    message: input.message,
    proposedDailyRate: input.counterDailyRate,
    proposedDates: counterDates,
    createdAt: new Date(),
  });

  await booking.save();
  return toPublicBooking(booking);
}

export async function listBookingsForUser(user: Principal) {
  let query: Record<string, unknown> = {};
  if (user.role === 'HYPERMARKET') {
    const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
    if (!store) return [];
    query = { storeId: store._id };
  } else if (user.role === 'COMPANY') {
    query = { companyId: new Types.ObjectId(user.id) };
  } else if (user.role === 'ADMIN') {
    // Supervision: ADMIN can view all bookings across all stores
    query = {};
  } else {
    throw new HttpError(403, 'Rôle non autorisé à consulter les réservations');
  }

  const bookings = await Booking.find(query).sort({ startsAt: -1 }).limit(100);
  return bookings.map(toPublicBooking);
}

export async function getBookingCalendar(user: Principal, spaceId?: string) {
  let storeId: Types.ObjectId | null = null;
  if (user.role === 'HYPERMARKET') {
    const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
    if (!store) return [];
    storeId = store._id;
  }

  // Privacy rule: COMPANY sees only ACCEPTED dates (day locks), never PENDING requests of other companies
  const statusFilter = user.role === 'COMPANY' ? 'ACCEPTED' : { $in: ['ACCEPTED', 'PENDING'] };

  const query: Record<string, unknown> = {
    status: statusFilter,
  };
  if (storeId) query.storeId = storeId;
  if (spaceId) query.spaceId = new Types.ObjectId(spaceId);

  const bookings = await Booking.find(query).sort({ startsAt: 1 });
  return bookings.map((b) => ({
    id: String(b._id),
    spaceId: String(b.spaceId),
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    status: b.status,
  }));
}

export async function getStorePublicPlan(storeId: string) {
  if (!Types.ObjectId.isValid(storeId)) {
    throw new HttpError(400, 'Identifiant de magasin invalide');
  }

  const store = await Store.findOne({ _id: new Types.ObjectId(storeId), isActive: true });
  if (!store) {
    throw new HttpError(404, 'Magasin introuvable');
  }

  const publishedRecord = await StoreLayoutModel.findOne({ storeId: store._id, published: { $ne: null } });
  const published = publishedRecord?.published ? publicLayout(layoutSchema.parse(publishedRecord.published)) : null;
  const publishedSpaceIds = published?.objects.flatMap(o => o.linkedSpaceId ? [new Types.ObjectId(o.linkedSpaceId)] : []) ?? [];
  const spaces = await PromotionSpace.find({
    $and: [{ storeId: store._id, status: 'ACTIVE' }, { _id: { $in: publishedSpaceIds } }],
  }).sort({ name: 1 });

  return {
    storeId: String(store._id),
    name: store.name,
    chain: store.chain,
    type: store.type,
    floorPlan: published ? { ...toFloorPlan(published), walls: published.objects.filter(o => o.type === 'wall').map(o => ({ position: [o.x, o.height / 2, o.z], size: [o.width, o.height, o.depth], rotationY: o.rotation })) } : null,
    spaces: spaces.map((s) => ({
      id: String(s._id),
      name: s.name,
      surfaceArea: s.surfaceArea,
      dimensions: getStandDimensions(s.surfaceArea),
      floorSpot: s.floorSpot || null,
      agentCapacity: s.agentCapacity,
      allowedActivities: s.allowedActivities,
      equipmentProvided: s.equipmentProvided,
    })),
  };
}
