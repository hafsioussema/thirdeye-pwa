import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { EngagementCoupon, type EngagementCouponDoc } from '@/models/EngagementCoupon';
import { EngagementIncentive } from '@/models/EngagementIncentive';
import { EngagementSession } from '@/models/EngagementSession';
import { type CouponPublicView, couponPublicView, couponStatus } from './participation';
import { sessionFor } from './scope';
import { codeLookup, normalizeCode } from './tokens';

/**
 * Redemption = the event that consumes a coupon. It is NOT a sale: without a checkout integration the platform only
 * knows that a coupon was validated, never what was bought or paid. Everything here is labelled "coupon redemptions".
 *
 * Authorization: the brand that owns the coupon, or a user holding an active `redeem` grant on the coupon's session
 * (a hypermarket only for its own venue). Anyone else gets the same 404 as for an unknown code.
 * Preview never writes. Confirmation is one conditional update, so concurrent attempts yield exactly one success.
 */
const NO_COUPON = () => new HttpError(404, 'Coupon not found', 'COUPON_NOT_FOUND');

async function authorizedCoupon(user: Principal, input: string): Promise<EngagementCouponDoc> {
  const code = normalizeCode(input);
  if (!code) throw NO_COUPON();
  const coupon = await EngagementCoupon.findOne({ lookup: codeLookup(code) }).lean();
  if (!coupon) throw NO_COUPON();
  try {
    await sessionFor(user, String(coupon.sessionId), 'redeem');
  } catch {
    throw NO_COUPON();
  }
  return coupon;
}

export type RedeemBlock = 'ALREADY_REDEEMED' | 'EXPIRED' | 'OFFER_SUSPENDED';

export interface RedemptionPreview {
  coupon: CouponPublicView;
  session: { name: string; storeName: string };
  canRedeem: boolean;
  blockedBy: RedeemBlock | null;
}

export async function previewRedemption(user: Principal, input: string, now = new Date()): Promise<RedemptionPreview> {
  const c = await authorizedCoupon(user, input);
  const [view, session, offer] = await Promise.all([couponPublicView(c, now), EngagementSession.findById(c.sessionId).select('name stand').lean(), EngagementIncentive.findById(c.incentiveId).select('status').lean()]);
  const status = couponStatus(c, offer?.status, now);
  const blockedBy: RedeemBlock | null = status === 'redeemed' ? 'ALREADY_REDEEMED' : status === 'expired' ? 'EXPIRED' : status === 'suspended' ? 'OFFER_SUSPENDED' : null;
  return { coupon: view, session: { name: session?.name ?? '', storeName: session?.stand.storeName ?? '' }, canRedeem: blockedBy === null, blockedBy };
}

export interface RedemptionResult {
  redeemed: true;
  /** true when this exact confirmation (same idempotency key, same person) had already succeeded. */
  replay: boolean;
  coupon: CouponPublicView;
}

export async function redeemCoupon(user: Principal, input: string, idempotencyKey: string, now = new Date()): Promise<RedemptionResult> {
  const c = await authorizedCoupon(user, input);
  const offer = await EngagementIncentive.findById(c.incentiveId).select('status').lean();
  // A suspension applies to every redemption that starts after it; one that is already past this check completes.
  if (c.status === 'issued' && now <= c.expiresAt && offer?.status === 'suspended') throw new HttpError(409, 'This offer is suspended', 'OFFER_SUSPENDED');

  const won = await EngagementCoupon.findOneAndUpdate(
    { _id: c._id, status: 'issued', expiresAt: { $gte: now } },
    { $set: { status: 'redeemed', redeemedAt: now, redeemedBy: user.id, redemptionKey: idempotencyKey } },
    { returnDocument: 'after' },
  ).lean();
  if (won) {
    audit('engagement.coupon.redeem', { actorId: user.id, couponId: String(c._id), sessionId: String(c.sessionId) });
    return { redeemed: true, replay: false, coupon: await couponPublicView(won, now) };
  }
  const now2 = (await EngagementCoupon.findById(c._id).lean())!;
  if (now2.status === 'redeemed') {
    if (now2.redemptionKey === idempotencyKey && String(now2.redeemedBy) === user.id) return { redeemed: true, replay: true, coupon: await couponPublicView(now2, now) };
    throw new HttpError(409, 'This coupon was already redeemed', 'ALREADY_REDEEMED');
  }
  throw new HttpError(409, 'This coupon has expired', 'EXPIRED');
}
