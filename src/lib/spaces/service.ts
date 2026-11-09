import { appendNotification } from './notifications';
import { literalSearch, type BookingFilters, type OfferFilters } from './list-query';
import type { BookingDoc } from '@/models/Booking';
import { audit } from '@/lib/auth/audit';
import { User } from '@/models/User';
import type { updateOfferBody } from './schemas';
import { StoreLayoutModel } from '@/models/StoreLayout';
import { layoutSchema } from '@/lib/layouts/schema';
import { publicLayout, toFloorPlan } from '@/lib/layouts/geometry';
import mongoose, { Types } from 'mongoose';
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
  if (!store) throw new HttpError(404, 'Profil du magasin introuvable');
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
  if (!store) throw new HttpError(404, 'Profil du magasin introuvable. Créez d’abord le profil de votre magasin.');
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
  if (!store) throw new HttpError(404, 'Profil du magasin introuvable');

  const zone = await SpaceZone.findOne({
    _id: new Types.ObjectId(input.zoneId),
    storeId: store._id,
  });
  if (!zone) throw new HttpError(404, 'Zone introuvable dans votre magasin');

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
  if (!store) throw new HttpError(404, 'Profil du magasin introuvable');

  const space = await PromotionSpace.findOne({
    _id: new Types.ObjectId(id),
    storeId: store._id,
  });
  if (!space) throw new HttpError(404, 'Promotion space not found');

  const sensitive = ['floorSpot', 'dimensions', 'surfaceArea', 'status', 'agentCapacity', 'allowedActivities', 'equipmentProvided', 'zoneId'] as const;
  const before = toPublicPromotionSpace(space);
  const changed = sensitive.some(key => input[key] !== undefined && JSON.stringify(input[key]) !== JSON.stringify(before[key]));
  if (changed) {
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    if (await Booking.exists({ spaceId: space._id, status: { $in: ['ACCEPTED', 'PENDING', 'COUNTER_OFFER'] }, endsAt: { $gte: today } })) {
      throw new HttpError(409, 'Cet espace possède des réservations actives. Ses dimensions, sa capacité, ses activités, ses équipements et sa disponibilité sont protégés.', 'RESERVED_SPACE_CHANGED');
    }
  }
  const area = input.surfaceArea ?? space.surfaceArea;
  const dimensions = input.dimensions ?? space.dimensions;
  if ((input.dimensions || input.surfaceArea !== undefined) && dimensions && Math.abs(dimensions.widthM * dimensions.depthM - area) > Math.max(0.05, area * 0.01)) throw new HttpError(400, 'Les dimensions doivent correspondre à la surface commerciale.', 'SPACE_AREA_MISMATCH');
  if (input.surfaceArea !== undefined || input.dimensions !== undefined) {
    const record = await StoreLayoutModel.findOne({ storeId: store._id });
    for (const board of [record?.draft, record?.published]) {
      const object = board?.objects.find(o => o.linkedSpaceId === id);
      if (object && (Math.abs(object.width * object.depth - area) > Math.max(0.05, area * 0.01) || input.dimensions && (Math.abs(object.width - input.dimensions.widthM) > 0.01 || Math.abs(object.depth - input.dimensions.depthM) > 0.01))) throw new HttpError(409, 'Modifiez le plan lié pour conserver des dimensions et une surface cohérentes.', 'LAYOUT_SPACE_MISMATCH');
    }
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
    if (!zone) throw new HttpError(404, 'Zone introuvable');
    space.zoneId = zone._id;
  }

  await space.save();
  audit('space.updated', { actorId: user.id, spaceId: id });
  return toPublicPromotionSpace(space);
}

export async function deleteSpace(user: Principal, id: string) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Magasin introuvable');

  const space = await PromotionSpace.findOne({
    _id: new Types.ObjectId(id),
    storeId: store._id,
  });
  if (!space) throw new HttpError(404, 'Espace introuvable');

  // Check active bookings
  const activeBookings = await Booking.countDocuments({
    spaceId: space._id,
    status: { $in: ['ACCEPTED', 'PENDING', 'COUNTER_OFFER'] },
    endsAt: { $gte: new Date() },
  });
  if (activeBookings > 0) {
    throw new HttpError(400, 'Impossible de supprimer un espace ayant des réservations en cours ou à venir');
  }

  if (await Booking.exists({ spaceId: space._id })) throw new HttpError(409, 'Cet espace possède un historique de réservations. Désactivez-le pour conserver cet historique.');
  if (await StoreLayoutModel.exists({ storeId: store._id, $or: [{ 'draft.objects.linkedSpaceId': id }, { 'published.objects.linkedSpaceId': id }] })) throw new HttpError(409, 'Cet espace est lié au plan. Désactivez-le ou retirez ses liens avant suppression.');
  await PromotionSpace.deleteOne({ _id: space._id });
  await SpaceOffer.deleteMany({ spaceId: space._id });
  audit('space.deleted', { actorId: user.id, spaceId: id });
  return { success: true };
}

// ==========================================
// OFFERS & MARKETPLACE
// ==========================================
export async function createOffer(user: Principal, input: z.infer<typeof createOfferBody>) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Magasin introuvable');

  const space = await PromotionSpace.findOne({
    _id: new Types.ObjectId(input.spaceId),
    storeId: store._id,
  });
  if (!space) throw new HttpError(404, 'Espace introuvable dans votre magasin');

  if (space.status !== 'ACTIVE' && input.isPublished) throw new HttpError(409, 'Activez l’espace avant de publier son offre.');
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

export async function listOwnedOffers(user: Principal) {
  if (user.role !== 'HYPERMARKET') throw new HttpError(403, 'Accès réservé au magasin');
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) return [];
  return (await SpaceOffer.find({ storeId: store._id }).sort({ createdAt: -1, _id: 1 })).map(toPublicSpaceOffer);
}
export async function updateOffer(user: Principal, id: string, input: z.infer<typeof updateOfferBody>) {
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Magasin introuvable');
  const offer = await SpaceOffer.findOne({ $and: [{ storeId: store._id }, { _id: new Types.ObjectId(id) }] });
  if (!offer) throw new HttpError(404, 'Offre introuvable');
  if (offer.archivedAt) throw new HttpError(409, 'Cette offre est archivée et ne peut plus être modifiée.');
  const min = input.minDurationDays ?? offer.minDurationDays, max = input.maxDurationDays === undefined ? offer.maxDurationDays : input.maxDurationDays;
  if (max != null && max < min) throw new HttpError(400, 'La durée maximale doit être supérieure à la durée minimale.');
  const { archive, ...changes } = input;
  if (changes.isPublished && !await PromotionSpace.exists({ _id: offer.spaceId, storeId: store._id, status: 'ACTIVE' })) throw new HttpError(409, 'Activez l’espace avant de publier son offre.');
  Object.assign(offer, changes);
  if (archive) { offer.archivedAt = new Date(); offer.isPublished = false; }
  const saved = await SpaceOffer.findOneAndUpdate({ _id: offer._id, storeId: store._id, archivedAt: null, updatedAt: offer.updatedAt }, { $set: { ...changes, ...(archive ? { archivedAt: offer.archivedAt, isPublished: false } : {}) } }, { returnDocument: 'after', runValidators: true });
  if (!saved) throw new HttpError(409, 'L’offre a changé. Rechargez avant de continuer.');
  audit('offer.updated', { actorId: user.id, offerId: id, archived: !!archive });
  return toPublicSpaceOffer(saved);
}

export async function listMarketplaceOffers(filters: Partial<OfferFilters> = {}) {
  const storeFilter: Record<string, unknown> = { isActive: true };
  if (filters.city) storeFilter['address.city'] = { $regex: literalSearch(filters.city), $options: 'i' };
  const spacesFilter: Record<string, unknown> = { status: 'ACTIVE' };
  if (filters.minSurface != null || filters.maxSurface != null) spacesFilter.surfaceArea = { ...(filters.minSurface != null ? {$gte:filters.minSurface}:{}), ...(filters.maxSurface != null ? {$lte:filters.maxSurface}:{}) };
  const [eligibleSpaces, eligibleStores] = await Promise.all([PromotionSpace.find(spacesFilter).select('_id'), Store.find(storeFilter).select('_id')]);
  const query: Record<string, unknown> = { isPublished:true, archivedAt:null, spaceId:{$in:eligibleSpaces.map(s=>s._id)}, storeId:{$in:eligibleStores.map(s=>s._id)} };
  if (filters.minPricePerDay != null || filters.maxPricePerDay != null) query.pricePerDay = { ...(filters.minPricePerDay != null ? {$gte:filters.minPricePerDay}:{}), ...(filters.maxPricePerDay != null ? {$lte:filters.maxPricePerDay}:{}) };
  if (filters.search) query.title = {$regex:literalSearch(filters.search),$options:'i'};
  const pageSize = filters.pageSize ?? 20;
  const total = filters.page ? await SpaceOffer.countDocuments(query) : 0;
  const cursor = SpaceOffer.find(query).sort({pricePerDay:1,_id:1});
  if (filters.page) cursor.skip((filters.page-1)*pageSize).limit(pageSize);
  const offers = await cursor;
  const [spaces,stores]=await Promise.all([PromotionSpace.find({_id:{$in:offers.map(o=>o.spaceId)}}),Store.find({_id:{$in:offers.map(o=>o.storeId)}})]);
  const sp = new Map(spaces.map(s=>[String(s._id),toPublicPromotionSpace(s)]));
  const st = new Map(stores.map(s=>[String(s._id),{...toPublicStore(s),floorPlan:null}]));
  const items=offers.map(o=>({...toPublicSpaceOffer(o),space:sp.get(String(o.spaceId))!,store:st.get(String(o.storeId))!}));
  return filters.page ? {items,total,page:filters.page,pageSize} : items;
}

// ==========================================
// BOOKINGS & CONFLICTS
// ==========================================
async function acquireSpaceDayLocks(
  spaceId: Types.ObjectId,
  bookingId: Types.ObjectId,
  startsAt: Date,
  endsAt: Date,
): Promise<Types.ObjectId[]> {
  const days = getDaysListUtc(startsAt, endsAt);
  // Own ids let a failed attempt roll back only what it inserted, never a concurrent winner's locks.
  const docs = days.map((day) => ({
    _id: new Types.ObjectId(),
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
      await SpaceDayLock.deleteMany({ _id: { $in: docs.map(d => d._id) } });
      throw new HttpError(409, 'Cet espace est déjà réservé sur ce créneau', 'SPACE_CONFLICT');
    }
    throw err;
  }
  return docs.map(d => d._id);
}

/** Applies a validated transition only if nobody changed the booking since it was read. */
async function commitTransition(
  booking: InstanceType<typeof Booking>,
  transition: ReturnType<typeof transitionBooking>,
  turn: Parameters<typeof booking.negotiation.push>[0],
  recipientId: Types.ObjectId,
  action: Parameters<typeof appendNotification>[2],
) {
  const previousStatus = booking.status;
  let acquired: Types.ObjectId[] = [];
  if (transition.nextStatus === 'ACCEPTED') {
    const available = await isSpaceAvailable(booking.spaceId, transition.startsAt, transition.endsAt, booking._id);
    if (!available) throw new HttpError(409, 'Cet espace est déjà réservé sur ce créneau', 'SPACE_CONFLICT');
    acquired = await acquireSpaceDayLocks(booking.spaceId, booking._id, transition.startsAt, transition.endsAt);
  } else if (previousStatus === 'ACCEPTED' && transition.nextStatus === 'CANCELLED') {
    // A booking whose stand contract both parties signed can't be cancelled here (Campaigns: the hypermarket withdraws
    // on chain instead, StandAgreement.withdraw, which settles its deposit).
    await assertNoSignedContract(booking._id);
  }
  booking.$where = { status: previousStatus, negotiation: { $size: booking.negotiation.length } };
  booking.status = transition.nextStatus;
  booking.startsAt = transition.startsAt;
  booking.endsAt = transition.endsAt;
  booking.proposedDailyRate = transition.proposedDailyRate;
  booking.totalPrice = transition.totalPrice;
  if (transition.cancellationReason) booking.cancellationReason = transition.cancellationReason;
  booking.negotiation.push(turn);
  appendNotification(booking, recipientId, action);
  try {
    await booking.save();
  } catch (err) {
    if (acquired.length) await SpaceDayLock.deleteMany({ _id: { $in: acquired } });
    if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'Vous avez déjà une demande en cours pour cet espace sur ces dates.', 'DUPLICATE_REQUEST');
    if (err instanceof mongoose.Error.DocumentNotFoundError || err instanceof mongoose.Error.VersionError) {
      throw new HttpError(409, 'Cette réservation a changé entre-temps. Rechargez avant de continuer.', 'BOOKING_STALE');
    }
    throw err;
  }
  if (previousStatus === 'ACCEPTED' && transition.nextStatus === 'CANCELLED') await releaseSpaceDayLocks(booking._id);
  return toPublicBooking(booking);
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
  const duplicate = await Booking.exists({ spaceId: space._id, companyId: new Types.ObjectId(user.id), status: { $in: ['PENDING', 'COUNTER_OFFER'] }, startsAt: { $lte: endsAt }, endsAt: { $gte: startsAt } });
  if (duplicate) throw new HttpError(409, 'Vous avez déjà une demande en cours pour cet espace sur ces dates.', 'DUPLICATE_REQUEST');

  const days = daysInclusive(startsAt, endsAt);
  if (input.offerId) {
    const offer = await SpaceOffer.findOne({ $and: [{ spaceId: space._id, storeId: space.storeId, isPublished: true, archivedAt: null }, { _id: new Types.ObjectId(input.offerId) }] });
    if (!offer) throw new HttpError(404, 'Offre introuvable');
    if (days < offer.minDurationDays || (offer.maxDurationDays && days > offer.maxDurationDays)) throw new HttpError(400, 'La durée ne respecte pas les conditions de cette offre');
  }
  const totalPrice = days * input.proposedDailyRate;

  const bookingId = new Types.ObjectId();
  let booking;
  try {
    booking = await Booking.create({
      _id: bookingId,
      notifications: [{eventId:`${bookingId}:1`,recipientId:store.ownerId,kind:'created',createdAt:new Date(),readAt:null}],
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
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'Vous avez déjà une demande en cours pour cet espace sur ces dates.', 'DUPLICATE_REQUEST');
    throw err;
  }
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
  if (!store) throw new HttpError(404, 'Magasin introuvable');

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

  return commitTransition(booking, transition, {
    senderId: new Types.ObjectId(user.id),
    role: 'HYPERMARKET',
    message: input.message,
    proposedDailyRate: input.counterDailyRate,
    proposedDates: counterDates,
    createdAt: new Date(),
  }, booking.companyId, input.action);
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

  const store = await Store.findById(booking.storeId).select('ownerId');
  if (!store) throw new HttpError(404, 'Magasin introuvable');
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

  return commitTransition(booking, transition, {
    senderId: new Types.ObjectId(user.id),
    role: 'COMPANY',
    message: input.message,
    proposedDailyRate: input.counterDailyRate,
    proposedDates: counterDates,
    createdAt: new Date(),
  }, store.ownerId, input.action);
}

async function bookingQuery(user: Principal, filters: Partial<BookingFilters> = {}) {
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

  const extra: Record<string, unknown> = {};
  if (filters.status) extra.status=filters.status;
  if (filters.from) extra.endsAt={$gte:parseUtcMidnight(filters.from)};
  if (filters.to) extra.startsAt={$lte:parseUtcMidnight(filters.to)};
  for (const key of ['space','company'] as const) if (filters[key]) {
    const value=filters[key]!;
    const ids = Types.ObjectId.isValid(value) ? [new Types.ObjectId(value)] : key==='space' ? (await PromotionSpace.find({name:{$regex:literalSearch(value),$options:'i'}}).select('_id')).map(d=>d._id) : (await User.find({role:'COMPANY',name:{$regex:literalSearch(value),$options:'i'}}).select('_id')).map(d=>d._id);
    extra[key==='space'?'spaceId':'companyId']={$in:ids};
  }
  if (filters.search) extra.$expr={$regexMatch:{input:{$toString:'$_id'},regex:literalSearch(filters.search.replace(/^#/,'')),options:'i'}};
  return Object.keys(extra).length ? {$and:[query,extra]} : query;
}
export async function listBookingsForUser(user: Principal, filters: Partial<BookingFilters> = {}) {
  const query=await bookingQuery(user,filters);
  if (Array.isArray(query)) return [];
  const bookings=await Booking.find(query).sort({startsAt:-1,_id:-1}).limit(0);
  return bookingNames(bookings);
}
export async function pageBookingsForUser(user: Principal, filters: BookingFilters) {
  const scope=await bookingQuery(user,filters), query=Array.isArray(scope)?{_id:{$in:[]}}:scope;
  const page=filters.page??1,pageSize=filters.pageSize;
  const [rows,total]=await Promise.all([Booking.find(query).sort({startsAt:-1,_id:-1}).skip((page-1)*pageSize).limit(pageSize),Booking.countDocuments(query)]);
  return {items:await bookingNames(rows),total,page,pageSize};
}
async function bookingNames(bookings: BookingDoc[]) {
  if (!bookings.length) return [];
  const [stores, spaces, companies] = await Promise.all([
    Store.find({ _id: { $in: bookings.map(b => b.storeId) } }).select('name').lean(),
    PromotionSpace.find({ _id: { $in: bookings.map(b => b.spaceId) } }).select('name').lean(),
    User.find({ _id: { $in: bookings.map(b => b.companyId) } }).select('name').lean(),
  ]);
  const names = (items: Array<{ _id: Types.ObjectId; name: string }>) => new Map(items.map(item => [String(item._id), item.name]));
  const st = names(stores), sp = names(spaces), co = names(companies);
  return bookings.map(b => ({ ...toPublicBooking(b), storeName: st.get(String(b.storeId)) ?? null, spaceName: sp.get(String(b.spaceId)) ?? null, companyName: co.get(String(b.companyId)) ?? null }));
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
    id: user.role === 'COMPANY' ? '' : String(b._id),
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
