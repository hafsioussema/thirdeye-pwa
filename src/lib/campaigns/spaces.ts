import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import type { CampaignDoc } from '@/models/Campaign';
import { CampaignContract } from '@/models/CampaignContract';
import { CampaignExpense } from '@/models/CampaignExpense';
import { CampaignSpace, type CampaignSpaceDoc } from '@/models/CampaignSpace';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { configuredChains } from './chain';
import { CATCH_UP, ranWithin, throttled } from './throttle';
import { closeContract, prepareContract } from './contracts';
import type { Booking, BookingEvents, StandSearch } from './emna-integrations';
import { bookingById, bookings, standDirectory } from './marketplace';
import type { CampaignStandsView, CreateCampaignBody, CreateCampaignView, RequestSpaceBody, SpaceView, StandDetailView, StandQuery } from './schemas';
import { createCampaign, findOwn, scopeFor } from './service';
import { statusOf } from './status';
import { restateStandCosts } from './ttc-restate';
import { listPresets } from './presets';
import { PROMOTER_RATES_IS_SAMPLE, promoterRates } from './providers';
import { estimatePrice, estimateWithTaxes, isDeadContract, OPEN_SPACE_STATUSES, PROMOTER_LEVELS, type PromoterLevel, withTaxes } from './types';

function toSpace(s: CampaignSpaceDoc): SpaceView {
  return {
    id: String(s._id),
    bookingId: s.bookingId,
    stand: { id: s.stand.id, name: s.stand.name, storeName: s.stand.storeName, city: s.stand.city },
    from: dayString(s.from),
    to: dayString(s.to),
    status: s.status,
    estimatedPrice: s.estimatedPrice,
    agreedPrice: s.agreedPrice ?? null,
    expenseId: s.expenseId ? String(s.expenseId) : null,
    confirmedAt: s.confirmedAt ? s.confirmedAt.toISOString() : s.expenseId ? s.createdAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
  };
}

/** Days a stand can still be booked for: from today (or the start) to the last day; null once archived or over. */
function bookablePeriod(c: CampaignDoc): { from: string; to: string } | null {
  const status = statusOf(c);
  if (status === 'archived' || status === 'finished') return null;
  const now = today();
  return { from: dayString(c.startsAt > now ? c.startsAt : now), to: dayString(c.endsAt) };
}

/** BF-13: stands allowing the campaign's type, free on its remaining period, with a price estimate for it. */
export async function standsForCampaign(company: Principal, id: string, q: StandQuery): Promise<CampaignStandsView> {
  const c = await findOwn(company, id);
  const period = bookablePeriod(c);
  const search: StandSearch = { ...q, type: c.type, ...(period && { from: period.from, to: period.to }) };
  const found = await standDirectory.search(search);
  return {
    period,
    stands: found.map((s) => ({ ...s, estimate: period ? estimateWithTaxes(s.prices, period.from, period.to) : null })),
  };
}

/** BF-14: one stand, seen from a campaign (can it be booked for it, and at what estimate). */
export async function standForCampaign(company: Principal, id: string, standId: string): Promise<StandDetailView> {
  const c = await findOwn(company, id);
  const stand = await standDirectory.get(standId);
  if (!stand) throw new HttpError(404, 'Introuvable');
  const period = bookablePeriod(c);
  return {
    stand,
    period,
    typeAllowed: stand.allowedTypes.includes(c.type),
    available: period ? await standDirectory.isAvailable(standId, period.from, period.to) : false,
    estimate: period ? estimateWithTaxes(stand.prices, period.from, period.to) : null,
  };
}

/**
 * The marketplace doesn't call BookingEvents (yet): Campaigns reads back the bookings still open and replays what
 * changed. Accepted: expense and contract (accepted()); refused or cancelled: closed(); a counter-offer: negotiating.
 * New dates from a counter-offer are copied first, so the expense and the contract use the agreed period.
 */
export function syncSpaces(company: Principal, campaignId?: string): Promise<void> {
  // Page loads catch up every CATCH_UP.spaces at most; a run for the whole company covers each campaign.
  if (campaignId && ranWithin(`spaces:${company.id}:all`, CATCH_UP.spaces)) return Promise.resolve();
  return throttled(`spaces:${company.id}:${campaignId ?? 'all'}`, CATCH_UP.spaces, () => pullSpaces(company, campaignId));
}

async function pullSpaces(company: Principal, campaignId?: string): Promise<void> {
  const open = await CampaignSpace.find({
    $and: [scopeFor(company), { status: { $in: OPEN_SPACE_STATUSES } }, ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])],
  }).lean();
  for (const space of open) {
    const b = await bookings.get(company, space.bookingId);
    if (b) await applyBooking(space, b); // null: not in the marketplace (e.g. made with the former sample data)
  }
  await restateStandCosts(company.id, campaignId); // stand costs recorded HT, from before budgets were TTC
}

/**
 * Called right after the hypermarket or the brand answered a booking in the marketplace (the route already checked
 * who may act on it): Campaigns catches up at once, so the contract exists as soon as the stand is accepted.
 */
export async function syncBooking(bookingId: string): Promise<void> {
  const space = await CampaignSpace.findOne({ bookingId }).lean();
  if (!space || !OPEN_SPACE_STATUSES.includes(space.status)) return; // not a campaign's stand, or already closed
  const b = await bookingById(bookingId);
  if (b) await applyBooking(space, b);
}

/** Replays one marketplace booking onto its campaign stand: new dates first, then the status change. */
async function applyBooking(space: CampaignSpaceDoc, b: Booking): Promise<void> {
  const moved = b.from !== dayString(space.from) || b.to !== dayString(space.to);
  if (moved) await CampaignSpace.updateOne({ _id: space._id }, { $set: { from: toDay(b.from), to: toDay(b.to) } });
  if (b.status === space.status) {
    // Accepted before the single-step flow (the brand had to confirm the price): engage it now.
    if (b.status === 'accepted' && !space.expenseId) await bookingEvents.accepted(b);
    return;
  }
  if (b.status === 'accepted') await bookingEvents.accepted(b);
  else if (b.status === 'refused' || b.status === 'cancelled') await bookingEvents.closed({ ...b, status: b.status });
  else await CampaignSpace.updateOne({ _id: space._id }, { $set: { status: b.status } });
}

/** How many stands the campaign has (any status), for its tab: a count, without asking the marketplace. */
export function countSpaces(company: Principal, id: string): Promise<number> {
  return CampaignSpace.countDocuments({ $and: [scopeFor(company), { campaignId: new Types.ObjectId(id) }] });
}

export async function listSpaces(company: Principal, id: string): Promise<SpaceView[]> {
  const c = await findOwn(company, id);
  await syncSpaces(company, id);
  const rows = await CampaignSpace.find({ $and: [scopeFor(company), { campaignId: c._id }] }).sort({ createdAt: -1, _id: -1 }).lean();
  return rows.map(toSpace);
}

/**
 * BF-15: asks the marketplace for a stand, within the campaign's remaining period. 409 `CAMPAIGN_LOCKED` once archived
 * or over, `STAND_TYPE_NOT_ALLOWED` when the stand refuses the campaign's type, `STAND_UNAVAILABLE` when taken.
 */
export async function requestSpace(company: Principal, id: string, b: RequestSpaceBody): Promise<SpaceView> {
  const c = await findOwn(company, id);
  const period = bookablePeriod(c);
  if (!period) throw new HttpError(409, 'La campagne est archivée ou terminée', 'CAMPAIGN_LOCKED');
  if (b.from < period.from || b.to > period.to) throw new HttpError(400, `from/to : doit être entre le ${period.from} et le ${period.to}`);
  const stand = await standDirectory.get(b.standId);
  if (!stand) throw new HttpError(404, 'Introuvable');
  if (!stand.allowedTypes.includes(c.type)) throw new HttpError(409, "Ce stand n'accepte pas ce type de campagne", 'STAND_TYPE_NOT_ALLOWED');

  const booking = await bookings.request(company, { standId: stand.id, campaignId: id, from: b.from, to: b.to });
  const row = await CampaignSpace.create({
    ...scopeFor(company),
    campaignId: c._id,
    bookingId: booking.id,
    stand: { id: stand.id, name: stand.name, storeName: stand.storeName, city: stand.city, hypermarketId: stand.hypermarketId },
    from: toDay(b.from),
    to: toDay(b.to),
    status: booking.status,
    estimatedPrice: estimatePrice(stand.prices, b.from, b.to),
  });
  // No contract at pending stage: expense and contract are created as soon as the booking is accepted (engageSpace)
  audit('campaign.space_requested', { actorId: company.id, campaignId: id, spaceId: String(row._id), standId: stand.id });
  return toSpace(row.toObject());
}

async function findSpace(company: Principal, id: string, spaceId: string) {
  const row = await CampaignSpace.findOne({ $and: [{ _id: spaceId, campaignId: new Types.ObjectId(id) }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  return row;
}

/** BF-17: cancels through the marketplace. An expense already created stays: the brand settles it. */
export async function cancelSpace(company: Principal, id: string, spaceId: string): Promise<SpaceView> {
  const space = await findSpace(company, id, spaceId);
  const booking = await bookings.cancel(company, space.bookingId);
  await bookingEvents.closed({ ...booking, status: 'cancelled' });
  audit('campaign.space_cancelled', { actorId: company.id, campaignId: id, spaceId });
  return toSpace(await findSpace(company, id, spaceId));
}

/**
 * BF-12 & BF-18: The brand confirms the accepted stand price.
 * Engages the "espaces" expense, builds the contract PDF, and transitions contract to to_sign.
 * 409 if the space is not accepted, or already confirmed, or if campaign is archived/finished.
 */
export async function confirmSpacePrice(company: Principal, id: string, spaceId: string): Promise<SpaceView> {
  const c = await findOwn(company, id);
  const status = statusOf(c);
  if (status === 'archived' || status === 'finished') {
    throw new HttpError(409, 'La campagne est archivée ou terminée', 'CAMPAIGN_LOCKED');
  }
  const space = await findSpace(company, id, spaceId);
  if (space.status !== 'accepted' || space.agreedPrice === null || space.agreedPrice === undefined || space.agreedPrice <= 0) {
    throw new HttpError(409, "L'hypermarché n'a pas encore accepté cet espace", 'SPACE_NOT_ACCEPTED');
  }
  return toSpace(await engageSpace(space));
}

/**
 * BF-12 & BF-18, one step: the accepted stand's "espaces" expense and its contract (PDF, to sign). Runs as soon as
 * the booking is accepted. Idempotent: a stand already engaged only gets its missing contract, if any.
 */
async function engageSpace(space: CampaignSpaceDoc): Promise<CampaignSpaceDoc> {
  const price = space.agreedPrice;
  if (space.status !== 'accepted' || !price || price <= 0) return space;
  // Its contract expired (or was cancelled) unsigned: the stand is off the campaign, even if the marketplace booking
  // still reads "accepted". Re-engaging it would bring back the expense the expiry voided.
  const contract = await CampaignContract.findOne({ spaceId: space._id }, { cancelledAt: 1, expiredAt: 1, documentHash: 1, brandSignedAt: 1, hypermarketSignedAt: 1, createdAt: 1 }).lean();
  if (contract && isDeadContract(contract)) return space;
  if (space.confirmedAt || space.expenseId) {
    await prepareContract(space, price); // no-op when the PDF exists
    return space;
  }

  // The stand's cost comes from the marketplace (source "stand", once per booking): the brand can't edit it by hand.
  const expense = await CampaignExpense.create({
    campaignId: space.campaignId,
    companyId: space.companyId,
    category: 'espaces',
    label: `${space.stand.name}, ${space.stand.storeName}`.slice(0, 120),
    amount: withTaxes(price), // budgets are TTC: the stand costs what its invoice will ask
    spentOn: today(),
    reference: `RES-${space.bookingId.slice(-8)}`,
    source: 'stand',
    sourceRef: space.bookingId,
    createdBy: space.companyId,
  }).catch((e: unknown) => {
    if ((e as { code?: number }).code === 11000) return null; // engaged at the same moment by a concurrent call
    throw e;
  });
  if (!expense) return (await CampaignSpace.findById(space._id).lean()) ?? space;

  const updatedSpace = await CampaignSpace.findOneAndUpdate(
    { _id: space._id, expenseId: null },
    { $set: { confirmedAt: new Date(), expenseId: expense._id } },
    { returnDocument: 'after' },
  ).lean();

  if (!updatedSpace) {
    // Engaged meanwhile by a concurrent call: keep theirs.
    await CampaignExpense.deleteOne({ _id: expense._id });
    return (await CampaignSpace.findById(space._id).lean()) ?? space;
  }

  await prepareContract(updatedSpace, price);

  audit('campaign.space_confirmed', {
    campaignId: String(space.campaignId),
    spaceId: String(space._id),
    expenseId: String(expense._id),
    amount: price,
  });
  await syncCampaignFinance(space.companyId, space.campaignId); // the stand's expense, in Finance too

  return updatedSpace;
}

/** Inbound, called by the marketplace (étudiant 1) when one of its bookings changes. Both are idempotent. */
export const bookingEvents: BookingEvents = {
  /** The marketplace accepted: the agreed price is recorded, then the expense and the contract are created at once. */
  async accepted(booking: Booking) {
    const accepted = await CampaignSpace.findOneAndUpdate(
      { bookingId: booking.id, status: { $ne: 'accepted' } },
      { $set: { status: 'accepted', agreedPrice: booking.agreedPrice } },
      { returnDocument: 'after' },
    ).lean();
    if (accepted) audit('campaign.space_accepted', { campaignId: String(accepted.campaignId), spaceId: String(accepted._id), amount: booking.agreedPrice });
    const space = accepted ?? (await CampaignSpace.findOne({ bookingId: booking.id }).lean());
    if (space) await engageSpace(space);
  },
  async closed(booking) {
    const space = await CampaignSpace.findOneAndUpdate({ bookingId: booking.id }, { $set: { status: booking.status } }).lean();
    if (space) await closeContract(space._id);
  },
};

/**
 * Creates the campaign, then asks the marketplace for each chosen stand. The campaign is kept even when a stand
 * can't be requested (taken meanwhile, wrong dates...): those come back in `failedStands` with the reason.
 */
export async function createCampaignWithStands(company: Principal, b: CreateCampaignBody): Promise<CreateCampaignView> {
  const campaign = await createCampaign(company, b);
  const spaces: SpaceView[] = [];
  const failedStands: { standId: string; code: string }[] = [];
  for (const s of b.stands ?? []) {
    try {
      spaces.push(await requestSpace(company, campaign.id, s));
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      failedStands.push({ standId: s.standId, code: e.code ?? (e.status === 404 ? 'NOT_FOUND' : 'INVALID') });
    }
  }
  return { campaign, spaces, failedStands };
}

/** What the campaign form offers: every published stand, the brand's own objectives and missions, and the promoter rates (equipment is planned in the logistics module). */
export async function campaignFormOptions(company: Principal) {
  const [presets, stands, any, ...byLevel] = await Promise.all([
    listPresets(company),
    standDirectory.search({}),
    promoterRates.dailyRate(null),
    ...PROMOTER_LEVELS.map((l) => promoterRates.dailyRate(l)),
  ]);
  const rates = { any, ...Object.fromEntries(PROMOTER_LEVELS.map((l, i) => [l, byLevel[i]])) } as Record<PromoterLevel | 'any', number>;
  return { stands, rates, presets, chains: configuredChains(), sample: { promoters: PROMOTER_RATES_IS_SAMPLE } };
}
