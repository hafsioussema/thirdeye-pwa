import mongoose, { Model, Schema, Types } from 'mongoose';
import { COUPON_OUTCOMES, type CouponOutcome, RESPONSE_SOURCES, type ResponseSource, VARIANT_KEYS, type VariantKey } from '@/lib/engagement/constants';
import type { Answer } from '@/lib/engagement/survey-schema';

/**
 * One completed survey. Append-only history: no route edits or deletes it. It stores no contact data, no IP and no
 * device id. `submissionKey` only makes a RETRY of the same submission harmless; it is not a person identifier.
 */
export interface EngagementResponseDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  sessionId: Types.ObjectId;
  campaignId: Types.ObjectId;
  surveyId: Types.ObjectId;
  surveySeriesId: Types.ObjectId;
  surveyVersion: number;
  submissionKey: string;
  answers: Answer[];
  /** Cached overall_rating (1-5) when the survey has one and it was answered. */
  rating?: number | null;
  couponOutcome: CouponOutcome;
  /** A/B experiment variant this respondent was shown (null when the session has no experiment). */
  variantKey?: VariantKey | null;
  /** `assisted` = typed by a promoter on the customer's behalf (possibly offline, then synced). */
  source?: ResponseSource;
  assistedBy?: Types.ObjectId | null;
  submittedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementResponseDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'EngagementSession', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    surveyId: { type: Schema.Types.ObjectId, ref: 'EngagementSurvey', required: true },
    surveySeriesId: { type: Schema.Types.ObjectId, required: true },
    surveyVersion: { type: Number, required: true },
    submissionKey: { type: String, required: true },
    answers: { type: Schema.Types.Mixed, default: () => [] },
    rating: { type: Number, default: null },
    couponOutcome: { type: String, enum: COUPON_OUTCOMES, default: 'pending' },
    variantKey: { type: String, enum: [...VARIANT_KEYS, null], default: null },
    source: { type: String, enum: RESPONSE_SOURCES, default: 'public' },
    assistedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    submittedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

schema.index({ sessionId: 1, submissionKey: 1 }, { unique: true }); // a retried submission finds its original
schema.index({ companyId: 1, sessionId: 1, submittedAt: -1 });
schema.index({ companyId: 1, campaignId: 1, submittedAt: -1 });
schema.index({ couponOutcome: 1, createdAt: 1 }); // recovery of submissions interrupted before their coupon

if (mongoose.models.EngagementResponse) mongoose.deleteModel('EngagementResponse');
export const EngagementResponse: Model<EngagementResponseDoc> = mongoose.model<EngagementResponseDoc>('EngagementResponse', schema);
