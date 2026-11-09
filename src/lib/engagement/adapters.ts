import { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { syncSpaces } from '../campaigns/spaces';
import { HttpError } from '../http/errors';
import { Campaign } from '@/models/Campaign';
import { CampaignSpace } from '@/models/CampaignSpace';
import { companyScope, NOT_FOUND, validId } from './scope';

/**
 * The ONLY place where Module 6 reads other modules' records. Read-only, scoped by the brand, and narrow: nothing here
 * writes to campaigns, bookings, teams or logistics.
 *
 * Location anchor: the campaign's own booked stand (CampaignSpace, status "accepted"). We deliberately do not look at
 * `Store` or `CatalogStore` (two unlinked store concepts) nor at TeamAssignment (which does not reference bookings).
 */

/** The brand's own campaign, or 404. */
export async function ownCampaign(user: Principal, id: string) {
  if (!validId(id)) throw NOT_FOUND();
  const campaign = await Campaign.findOne({ $and: [{ _id: id }, companyScope(user)] }).lean();
  if (!campaign) throw NOT_FOUND();
  return campaign;
}

export type BookedStand = {
  id: Types.ObjectId;
  campaignId: Types.ObjectId;
  stand: { id: string; name: string; storeName: string; city: string; hypermarketId: string };
  from: Date;
  to: Date;
};

/** The campaign's accepted stand booking `spaceId`, or an error saying what is wrong with it. */
export async function acceptedStand(user: Principal, campaignId: string, spaceId: string): Promise<BookedStand> {
  await ownCampaign(user, campaignId);
  if (!validId(spaceId)) throw NOT_FOUND();
  // Booking answers reach campaigns by sync on read: do it for this campaign so "accepted" is current.
  await syncSpaces(user, campaignId).catch(() => undefined);
  const space = await CampaignSpace.findOne({ $and: [{ _id: spaceId, campaignId }, companyScope(user)] }).lean();
  if (!space) throw NOT_FOUND();
  if (space.status !== 'accepted') throw new HttpError(409, 'The stand booking is not accepted yet', 'STAND_NOT_ACCEPTED');
  return { id: space._id, campaignId: space.campaignId, stand: space.stand, from: space.from, to: space.to };
}

/** The accepted stand bookings of a campaign (for the session form). */
export async function acceptedStands(user: Principal, campaignId: string) {
  await ownCampaign(user, campaignId);
  await syncSpaces(user, campaignId).catch(() => undefined);
  const rows = await CampaignSpace.find({ $and: [{ campaignId, status: 'accepted' }, companyScope(user)] }).sort({ from: 1 }).lean();
  return rows.map((s) => ({ id: String(s._id), stand: s.stand, from: s.from.toISOString().slice(0, 10), to: s.to.toISOString().slice(0, 10) }));
}

/** The brand's campaigns, newest first, for selectors: id, name, client, dates only. */
export async function campaignOptions(user: Principal) {
  const rows = await Campaign.find(companyScope(user)).sort({ startsAt: -1 }).limit(200).select('name client startsAt endsAt').lean();
  return rows.map((c) => ({ id: String(c._id), name: c.name, client: c.client, startsAt: c.startsAt.toISOString().slice(0, 10), endsAt: c.endsAt.toISOString().slice(0, 10) }));
}
