import mongoose, { Model, Schema, Types } from 'mongoose';
import { LIMITS, SESSION_STATUSES, type SessionStatus } from '@/lib/engagement/constants';

/**
 * A customer activity at one booked stand during a period: the QR customers scan, the survey they answer and the offer
 * they may receive. It does NOT replace a team assignment or attendance (Module 4). The location anchor is the
 * campaign's booked stand (`CampaignSpace`), copied here as a snapshot so history survives later booking changes.
 */
export interface EngagementSessionDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  campaignId: Types.ObjectId;
  name: string;
  /** CampaignSpace id (Module 2): the stand that was booked and accepted for this campaign. */
  campaignSpaceId: Types.ObjectId;
  stand: { id: string; name: string; storeName: string; city: string; hypermarketId: string };
  /** The promoter running it. Also holds an `operate` grant (EngagementAccess). */
  promoterId: Types.ObjectId;
  /** The pinned survey VERSION (a published EngagementSurvey document). */
  surveyId: Types.ObjectId;
  surveySeriesId: Types.ObjectId;
  surveyVersion: number;
  incentiveId?: Types.ObjectId | null;
  startsAt: Date;
  endsAt: Date;
  target: number;
  status: SessionStatus;
  openedAt?: Date | null;
  closedAt?: Date | null;
  /** Part of the public link's signature: rotating it kills the printed QR. */
  linkVersion: number;
  /**
   * Optional A/B experiment. Variant A is this session's own survey + offer; this holds variant B. Editable in draft only.
   * Customers are assigned a variant by a stable hash of (session, their random assignment key).
   */
  experiment?: {
    name: string;
    labelA: string;
    labelB: string;
    surveyId: Types.ObjectId;
    surveySeriesId: Types.ObjectId;
    surveyVersion: number;
    incentiveId?: Types.ObjectId | null;
  } | null;
  /** Set only by `npm run seed:engagement`: the Délice demonstration data, labelled as such everywhere. */
  isDemo?: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementSessionDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    campaignSpaceId: { type: Schema.Types.ObjectId, ref: 'CampaignSpace', required: true },
    stand: {
      id: { type: String, required: true },
      name: { type: String, required: true },
      storeName: { type: String, required: true },
      city: { type: String, required: true },
      hypermarketId: { type: String, required: true },
    },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    surveyId: { type: Schema.Types.ObjectId, ref: 'EngagementSurvey', required: true },
    surveySeriesId: { type: Schema.Types.ObjectId, required: true },
    surveyVersion: { type: Number, required: true },
    incentiveId: { type: Schema.Types.ObjectId, ref: 'EngagementIncentive', default: null },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    target: { type: Number, required: true, min: 1, max: LIMITS.sessionTarget },
    status: { type: String, enum: SESSION_STATUSES, default: 'draft' },
    openedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    linkVersion: { type: Number, default: 0 },
    experiment: { type: Schema.Types.Mixed, default: null },
    isDemo: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, startsAt: -1 });
schema.index({ promoterId: 1, startsAt: -1 });
schema.index({ companyId: 1, campaignId: 1 });
schema.index({ surveyId: 1 }); // "is this survey version used?"
schema.index({ incentiveId: 1 });

if (mongoose.models.EngagementSession) mongoose.deleteModel('EngagementSession');
export const EngagementSession: Model<EngagementSessionDoc> = mongoose.model<EngagementSessionDoc>('EngagementSession', schema);
