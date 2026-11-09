import mongoose, { Model, Schema, Types } from 'mongoose';
import { INCENTIVE_STATUSES, LIMITS, type IncentiveStatus } from '@/lib/engagement/constants';

/**
 * The RULES of a promotional offer (not a coupon, not a redemption). Money is TND with up to 3 decimals, like campaigns.
 * Every coupon snapshots the terms below at issuance (see EngagementCoupon.terms), so editing an offer never changes a
 * coupon that already exists. How many were issued is the number of coupons, never a counter that could drift.
 */
export interface EngagementIncentiveDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  campaignId: Types.ObjectId;
  title: string;
  description: string;
  redemptionInstructions: string;
  /** Free label chosen by the brand ("Yaourt nature 4x125 g"); no product catalogue exists in the platform. */
  productLabel: string;
  /** Fixed discount in TND. */
  discount: number;
  /** Valid days, UTC, inclusive. */
  validFrom: Date;
  validTo: Date;
  maxQuantity: number;
  eligibility: {
    /** A coupon expires this many days after its issuance, but never after `validTo`. Empty: it lives until `validTo`. */
    couponValidDays?: number | null;
  };
  status: IncentiveStatus;
  /** Bumped on every change to the terms, kept on coupons so a disagreement can be traced. */
  termsRevision: number;
  activatedAt?: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementIncentiveDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    title: { type: String, required: true, trim: true, maxlength: LIMITS.title },
    description: { type: String, default: '', trim: true, maxlength: LIMITS.description },
    redemptionInstructions: { type: String, default: '', trim: true, maxlength: LIMITS.description },
    productLabel: { type: String, default: '', trim: true, maxlength: 120 },
    discount: { type: Number, required: true, min: 0.001 },
    validFrom: { type: Date, required: true },
    validTo: { type: Date, required: true },
    maxQuantity: { type: Number, required: true, min: 1, max: LIMITS.offerMaxQuantity },
    eligibility: {
      type: new Schema({ couponValidDays: { type: Number, min: 1, max: 365, default: null } }, { _id: false }),
      default: () => ({}),
    },
    status: { type: String, enum: INCENTIVE_STATUSES, default: 'draft' },
    termsRevision: { type: Number, default: 1 },
    activatedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, updatedAt: -1 });
schema.index({ companyId: 1, campaignId: 1 });

if (mongoose.models.EngagementIncentive) mongoose.deleteModel('EngagementIncentive');
export const EngagementIncentive: Model<EngagementIncentiveDoc> = mongoose.model<EngagementIncentiveDoc>('EngagementIncentive', schema);
