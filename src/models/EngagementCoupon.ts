import mongoose, { Model, Schema, Types } from 'mongoose';
import { COUPON_STATUSES, type CouponStatus, VARIANT_KEYS, type VariantKey } from '@/lib/engagement/constants';

/**
 * One individual entitlement. The credential is NOT stored: it is derived from the id with a server secret
 * (lib/engagement/tokens.ts) and only its keyed lookup value is indexed, so a database copy reveals no usable code.
 *
 * Capacity: `serial` is 1..maxQuantity of the offer and (incentiveId, serial) is unique, so the offer can never issue
 * more than its quantity, even under concurrency and without transactions. `responseId` is unique, so one submission
 * can never get two coupons. Redemption is one conditional update (status issued -> redeemed).
 */
export interface EngagementCouponDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  campaignId: Types.ObjectId;
  sessionId: Types.ObjectId;
  responseId: Types.ObjectId;
  incentiveId: Types.ObjectId;
  serial: number;
  /** A/B variant of the submission this coupon came from. */
  variantKey?: VariantKey | null;
  /** Keyed lookup of the credential. */
  lookup: string;
  /** What the customer was promised, frozen at issuance. */
  terms: {
    title: string;
    productLabel: string;
    discount: number;
    redemptionInstructions: string;
    termsRevision: number;
  };
  issuedAt: Date;
  expiresAt: Date;
  status: CouponStatus;
  redeemedAt?: Date | null;
  redeemedBy?: Types.ObjectId | null;
  /** The client's idempotency key of the confirming request: a retry of the same confirmation answers the same. */
  redemptionKey?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementCouponDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'EngagementSession', required: true },
    responseId: { type: Schema.Types.ObjectId, ref: 'EngagementResponse', required: true },
    incentiveId: { type: Schema.Types.ObjectId, ref: 'EngagementIncentive', required: true },
    serial: { type: Number, required: true, min: 1 },
    variantKey: { type: String, enum: [...VARIANT_KEYS, null], default: null },
    lookup: { type: String, required: true },
    terms: {
      title: { type: String, required: true },
      productLabel: { type: String, default: '' },
      discount: { type: Number, required: true },
      redemptionInstructions: { type: String, default: '' },
      termsRevision: { type: Number, required: true },
    },
    issuedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: COUPON_STATUSES, default: 'issued' },
    redeemedAt: { type: Date, default: null },
    redeemedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    redemptionKey: { type: String, default: null },
  },
  { timestamps: true },
);

schema.index({ lookup: 1 }, { unique: true });
schema.index({ responseId: 1 }, { unique: true });
schema.index({ incentiveId: 1, serial: 1 }, { unique: true });
schema.index({ companyId: 1, sessionId: 1, issuedAt: -1 });
schema.index({ companyId: 1, redeemedAt: -1 });

if (mongoose.models.EngagementCoupon) mongoose.deleteModel('EngagementCoupon');
export const EngagementCoupon: Model<EngagementCouponDoc> = mongoose.model<EngagementCouponDoc>('EngagementCoupon', schema);
