import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementIncentive, type EngagementIncentiveDoc } from '@/models/EngagementIncentive';
import { EngagementSession } from '@/models/EngagementSession';
import { ownCampaign } from './adapters';
import type { IncentiveStatus } from './constants';
import { companyScope, NOT_FOUND, oid, validId } from './scope';

export interface IncentiveView {
  id: string;
  campaignId: string;
  title: string;
  description: string;
  redemptionInstructions: string;
  productLabel: string;
  discount: number;
  validFrom: string;
  validTo: string;
  maxQuantity: number;
  eligibility: { couponValidDays: number | null };
  status: IncentiveStatus;
  termsRevision: number;
  createdAt: string;
  updatedAt: string;
}

export interface IncentiveStats {
  issued: number;
  redeemed: number;
  remaining: number;
}

export const toIncentive = (o: EngagementIncentiveDoc): IncentiveView => ({
  id: String(o._id),
  campaignId: String(o.campaignId),
  title: o.title,
  description: o.description,
  redemptionInstructions: o.redemptionInstructions,
  productLabel: o.productLabel,
  discount: o.discount,
  validFrom: dayString(o.validFrom),
  validTo: dayString(o.validTo),
  maxQuantity: o.maxQuantity,
  eligibility: { couponValidDays: o.eligibility?.couponValidDays ?? null },
  status: o.status,
  termsRevision: o.termsRevision,
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt.toISOString(),
});

export async function findOwnIncentive(user: Principal, id: string): Promise<EngagementIncentiveDoc> {
  if (!validId(id)) throw NOT_FOUND();
  const o = await EngagementIncentive.findOne({ $and: [{ _id: id }, companyScope(user)] }).lean();
  if (!o) throw NOT_FOUND();
  return o;
}

async function conflict(user: Principal, id: string, message: string, code: string): Promise<never> {
  await findOwnIncentive(user, id);
  throw new HttpError(409, message, code);
}

/** Issued = coupons that exist (the only source of truth); redeemed = those consumed. */
export async function statsFor(user: Principal, ids: EngagementIncentiveDoc['_id'][]): Promise<Map<string, { issued: number; redeemed: number }>> {
  if (!ids.length) return new Map();
  const rows = await EngagementCoupon.aggregate<{ _id: unknown; issued: number; redeemed: number }>([
    { $match: { $and: [companyScope(user), { incentiveId: { $in: ids } }] } },
    { $group: { _id: '$incentiveId', issued: { $sum: 1 }, redeemed: { $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, 1, 0] } } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { issued: r.issued, redeemed: r.redeemed }]));
}

export async function listIncentives(user: Principal, q: { status?: IncentiveStatus; campaignId?: string }) {
  const filters: Record<string, unknown>[] = [companyScope(user)];
  if (q.status) filters.push({ status: q.status });
  if (q.campaignId) filters.push({ campaignId: oid(q.campaignId) });
  const rows = await EngagementIncentive.find({ $and: filters }).sort({ updatedAt: -1 }).limit(500).lean();
  const stats = await statsFor(user, rows.map((r) => r._id));
  return rows.map((r) => {
    const s = stats.get(String(r._id)) ?? { issued: 0, redeemed: 0 };
    return { ...toIncentive(r), stats: { ...s, remaining: Math.max(0, r.maxQuantity - s.issued) } };
  });
}

export async function incentiveDetail(user: Principal, id: string) {
  const o = await findOwnIncentive(user, id);
  const s = (await statsFor(user, [o._id])).get(String(o._id)) ?? { issued: 0, redeemed: 0 };
  const sessions = await EngagementSession.countDocuments({ $and: [{ $or: [{ incentiveId: o._id }, { 'experiment.incentiveId': o._id }] }, companyScope(user)] });
  return { ...toIncentive(o), stats: { ...s, remaining: Math.max(0, o.maxQuantity - s.issued) } satisfies IncentiveStats, sessions };
}

type Fields = {
  campaignId: string;
  title: string;
  description: string;
  redemptionInstructions: string;
  productLabel: string;
  discount: number;
  validFrom: string;
  validTo: string;
  maxQuantity: number;
  eligibility: { couponValidDays: number | null };
};

export async function createIncentive(user: Principal, b: Fields) {
  await ownCampaign(user, b.campaignId);
  const doc = await EngagementIncentive.create({
    companyId: oid(user.id),
    createdBy: oid(user.id),
    campaignId: oid(b.campaignId),
    title: b.title,
    description: b.description,
    redemptionInstructions: b.redemptionInstructions,
    productLabel: b.productLabel,
    discount: b.discount,
    validFrom: toDay(b.validFrom),
    validTo: toDay(b.validTo),
    maxQuantity: b.maxQuantity,
    eligibility: b.eligibility,
    status: 'draft',
  });
  audit('engagement.incentive.create', { actorId: user.id, incentiveId: String(doc._id) });
  return toIncentive(doc.toObject());
}

/**
 * Drafts are fully editable. Once the offer is active or suspended, coupons may exist and carry a frozen copy of the
 * terms, so what could change their value or lifetime is locked: the discount and the coupon lifetime once any coupon
 * was issued, and the quantity can never go below what was issued. An archived offer is read-only.
 */
export async function updateIncentive(user: Principal, id: string, b: Partial<Omit<Fields, 'campaignId'>>) {
  const o = await findOwnIncentive(user, id);
  if (o.status === 'archived') throw new HttpError(409, 'An archived offer cannot be edited', 'INCENTIVE_ARCHIVED');
  const issued = (await statsFor(user, [o._id])).get(String(o._id))?.issued ?? 0;
  if (issued > 0) {
    if (b.discount !== undefined && b.discount !== o.discount) throw new HttpError(409, 'The discount cannot change once coupons were issued: create a new offer', 'INCENTIVE_LOCKED');
    if (b.eligibility !== undefined && b.eligibility.couponValidDays !== (o.eligibility?.couponValidDays ?? null)) throw new HttpError(409, 'The coupon lifetime cannot change once coupons were issued', 'INCENTIVE_LOCKED');
  }
  if (b.maxQuantity !== undefined && b.maxQuantity < issued) throw new HttpError(409, `Quantity cannot be lower than the ${issued} coupons already issued`, 'INCENTIVE_QUANTITY');
  const validFrom = b.validFrom ? toDay(b.validFrom) : o.validFrom;
  const validTo = b.validTo ? toDay(b.validTo) : o.validTo;
  if (validTo < validFrom) throw new HttpError(400, 'validTo must be on or after validFrom', 'VALIDATION_ERROR');

  const set: Record<string, unknown> = { validFrom, validTo };
  for (const k of ['title', 'description', 'redemptionInstructions', 'productLabel', 'discount', 'maxQuantity', 'eligibility'] as const) if (b[k] !== undefined) set[k] = b[k];
  // The filter pins the state we validated against: a concurrent archive or a first coupon makes this a 409, not a silent edit.
  const row = await EngagementIncentive.findOneAndUpdate(
    { $and: [{ _id: id, status: { $ne: 'archived' }, updatedAt: o.updatedAt }, companyScope(user)] },
    { $set: set, $inc: { termsRevision: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) return conflict(user, id, 'The offer changed meanwhile, reload and try again', 'INCENTIVE_CONFLICT');
  audit('engagement.incentive.update', { actorId: user.id, incentiveId: id, termsRevision: row.termsRevision });
  return toIncentive(row);
}

const TRANSITIONS: Record<'activate' | 'suspend' | 'archive', { from: IncentiveStatus[]; to: IncentiveStatus }> = {
  activate: { from: ['draft', 'suspended'], to: 'active' },
  suspend: { from: ['active'], to: 'suspended' },
  archive: { from: ['draft', 'active', 'suspended'], to: 'archived' },
};

/**
 * Lifecycle. Suspended = reversible pause: no new coupon AND no redemption while suspended. Archived = final: no new
 * coupon, but coupons already issued stay redeemable until they expire (a customer keeps what they were promised).
 */
export async function changeIncentiveStatus(user: Principal, id: string, action: keyof typeof TRANSITIONS) {
  const o = await findOwnIncentive(user, id);
  const t = TRANSITIONS[action];
  if (action === 'activate' && o.validTo < today()) throw new HttpError(409, 'The validity period is already over', 'INCENTIVE_EXPIRED');
  if (action === 'activate') await ownCampaign(user, String(o.campaignId));
  const set: Record<string, unknown> = { status: t.to };
  if (action === 'activate' && !o.activatedAt) set.activatedAt = new Date();
  const row = await EngagementIncentive.findOneAndUpdate({ $and: [{ _id: id, status: { $in: t.from } }, companyScope(user)] }, { $set: set }, { returnDocument: 'after' }).lean();
  if (!row) return conflict(user, id, `Cannot ${action} an offer that is ${o.status}`, 'INCENTIVE_TRANSITION');
  audit('engagement.incentive.status', { actorId: user.id, incentiveId: id, status: t.to });
  return toIncentive(row);
}

/** Only an offer that was never activated and nothing refers to. */
export async function deleteIncentive(user: Principal, id: string) {
  const o = await findOwnIncentive(user, id);
  const used = await EngagementSession.countDocuments({ $and: [{ $or: [{ incentiveId: o._id }, { 'experiment.incentiveId': o._id }] }, companyScope(user)] });
  if (o.status !== 'draft' || o.activatedAt || used > 0) throw new HttpError(409, 'Only an unused draft offer can be deleted', 'INCENTIVE_NOT_DELETABLE');
  const res = await EngagementIncentive.deleteOne({ $and: [{ _id: id, status: 'draft', activatedAt: null }, companyScope(user)] });
  if (res.deletedCount === 0) return conflict(user, id, 'Only an unused draft offer can be deleted', 'INCENTIVE_NOT_DELETABLE');
  audit('engagement.incentive.delete', { actorId: user.id, incentiveId: id });
}
