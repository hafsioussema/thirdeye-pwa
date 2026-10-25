import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import type { CampaignDoc } from '@/models/Campaign';
import { CampaignExpense } from '@/models/CampaignExpense';
import { CampaignSpace, type CampaignSpaceDoc } from '@/models/CampaignSpace';
import { closeContract, openContract, prepareContract } from './contracts';
import type { Booking, BookingEvents, StandSearch } from './emna-integrations';
import { bookings, MARKETPLACE_IS_SAMPLE, standDirectory } from './marketplace';
import { decideSampleBooking } from './sample-marketplace';
import type { CampaignStandsView, CreateCampaignBody, CreateCampaignView, RequestSpaceBody, SpaceView, StandDetailView, StandQuery } from './schemas';
import { createCampaign, findOwn, scopeFor } from './service';
import { statusOf } from './status';
import { LOGISTICS_IS_SAMPLE, logisticsCatalog, PROMOTER_RATES_IS_SAMPLE, promoterRates } from './providers';
import { estimatePrice, OPEN_SPACE_STATUSES, PROMOTER_LEVELS, type PromoterLevel } from './types';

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
    sample: MARKETPLACE_IS_SAMPLE,
    period,
    stands: found.map((s) => ({ ...s, estimate: period ? estimatePrice(s.prices, period.from, period.to) : null })),
  };
}

/** BF-14: one stand, seen from a campaign (can it be booked for it, and at what estimate). */
export async function standForCampaign(company: Principal, id: string, standId: string): Promise<StandDetailView> {
  const c = await findOwn(company, id);
  const stand = await standDirectory.get(standId);
  if (!stand) throw new HttpError(404, 'Not Found');
  const period = bookablePeriod(c);
  return {
    sample: MARKETPLACE_IS_SAMPLE,
    stand,
    period,
    typeAllowed: stand.allowedTypes.includes(c.type),
    available: period ? await standDirectory.isAvailable(standId, period.from, period.to) : false,
    estimate: period ? estimatePrice(stand.prices, period.from, period.to) : null,
  };
}

/**
 * The marketplace doesn't call BookingEvents (yet): Campaigns reads back the bookings still open and replays what
 * changed. Accepted: expense and contract (accepted()); refused or cancelled: closed(); a counter-offer: negotiating.
 * New dates from a counter-offer are copied first, so the expense and the contract use the agreed period.
 */
export async function syncSpaces(company: Principal, campaignId?: string): Promise<void> {
  const open = await CampaignSpace.find({
    $and: [scopeFor(company), { status: { $in: OPEN_SPACE_STATUSES } }, ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])],
  }).lean();
  for (const space of open) {
    const b = await bookings.get(company, space.bookingId);
    if (!b) continue; // not in the marketplace (e.g. made with the former sample data)
    const moved = b.from !== dayString(space.from) || b.to !== dayString(space.to);
    if (moved) await CampaignSpace.updateOne({ _id: space._id }, { $set: { from: toDay(b.from), to: toDay(b.to) } });
    if (b.status === space.status) continue;
    if (b.status === 'accepted') await bookingEvents.accepted(b);
    else if (b.status === 'refused' || b.status === 'cancelled') await bookingEvents.closed({ ...b, status: b.status });
    else await CampaignSpace.updateOne({ _id: space._id }, { $set: { status: b.status } });
  }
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
  if (!period) throw new HttpError(409, 'Campaign is archived or over', 'CAMPAIGN_LOCKED');
  if (b.from < period.from || b.to > period.to) throw new HttpError(400, `from/to: must be within ${period.from} and ${period.to}`);
  const stand = await standDirectory.get(b.standId);
  if (!stand) throw new HttpError(404, 'Not Found');
  if (!stand.allowedTypes.includes(c.type)) throw new HttpError(409, "Stand doesn't allow this campaign's type", 'STAND_TYPE_NOT_ALLOWED');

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
  await openContract(row.toObject()); // the contract exists from the request, pending the hypermarket's answer
  audit('campaign.space_requested', { actorId: company.id, campaignId: id, spaceId: String(row._id), standId: stand.id });
  return toSpace(row.toObject());
}

async function findSpace(company: Principal, id: string, spaceId: string) {
  const row = await CampaignSpace.findOne({ $and: [{ _id: spaceId, campaignId: new Types.ObjectId(id) }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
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

/** Sample marketplace only: plays the hypermarket's answer so the flow can be tried. 404 once the real one is bound. */
export async function simulateDecision(company: Principal, id: string, spaceId: string, decision: 'accepted' | 'refused'): Promise<SpaceView> {
  if (!MARKETPLACE_IS_SAMPLE) throw new HttpError(404, 'Not Found');
  const space = await findSpace(company, id, spaceId);
  const booking = await decideSampleBooking(company, space.bookingId, decision);
  if (booking.status === 'accepted') await bookingEvents.accepted(booking);
  else await bookingEvents.closed({ ...booking, status: 'refused' });
  return toSpace(await findSpace(company, id, spaceId));
}

/** Inbound, called by the marketplace (étudiant 1) when one of its bookings changes. Both are idempotent. */
export const bookingEvents: BookingEvents = {
  /** BF-12 and BF-18: the agreed price becomes an "espaces" expense, once, and the contract gets its PDF. */
  async accepted(booking: Booking) {
    const space = await CampaignSpace.findOneAndUpdate(
      { bookingId: booking.id, status: { $ne: 'accepted' } },
      { $set: { status: 'accepted', agreedPrice: booking.agreedPrice } },
      { new: true },
    ).lean();
    if (!space || booking.agreedPrice === null || booking.agreedPrice <= 0) return;
    await prepareContract(space, booking.agreedPrice);
    if (space.expenseId) return;
    const expense = await CampaignExpense.create({
      campaignId: space.campaignId,
      companyId: space.companyId,
      category: 'espaces',
      label: `${space.stand.name}, ${space.stand.storeName}`.slice(0, 120),
      amount: booking.agreedPrice,
      spentOn: today(),
      reference: `RES-${booking.id.slice(-8)}`,
      createdBy: space.companyId,
    });
    await CampaignSpace.updateOne({ _id: space._id }, { $set: { expenseId: expense._id } });
    audit('campaign.space_accepted', { campaignId: String(space.campaignId), spaceId: String(space._id), expenseId: String(expense._id), amount: booking.agreedPrice });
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

/** What the campaign form offers: every published stand, the logistics catalogue and the promoter rates. */
export async function campaignFormOptions() {
  const [stands, items, any, ...byLevel] = await Promise.all([
    standDirectory.search({}),
    logisticsCatalog.items(),
    promoterRates.dailyRate(null),
    ...PROMOTER_LEVELS.map((l) => promoterRates.dailyRate(l)),
  ]);
  const rates = { any, ...Object.fromEntries(PROMOTER_LEVELS.map((l, i) => [l, byLevel[i]])) } as Record<PromoterLevel | 'any', number>;
  return { stands, items, rates, sample: { stands: MARKETPLACE_IS_SAMPLE, promoters: PROMOTER_RATES_IS_SAMPLE, logistics: LOGISTICS_IS_SAMPLE } };
}
