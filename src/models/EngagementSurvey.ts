import mongoose, { Model, Schema, Types } from 'mongoose';
import { LIMITS, SURVEY_LOCALES, SURVEY_STATUSES, type SurveyLocale, type SurveyStatus } from '@/lib/engagement/constants';
import type { Question } from '@/lib/engagement/survey-schema';

/**
 * One VERSION of a customer survey. A "survey" is a series (`seriesId`) of versions: a draft is edited in place, a
 * published version is immutable, and changing it creates the next draft (`version + 1`). Sessions pin one version and
 * every response keeps the version it answered.
 */
export interface EngagementSurveyDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  seriesId: Types.ObjectId;
  version: number;
  campaignId?: Types.ObjectId | null;
  title: string;
  description: string;
  locale: SurveyLocale;
  questions: Question[];
  status: SurveyStatus;
  publishedAt?: Date | null;
  archivedAt?: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementSurveyDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    seriesId: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true, min: 1 },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
    title: { type: String, required: true, trim: true, maxlength: LIMITS.title },
    description: { type: String, default: '', trim: true, maxlength: LIMITS.description },
    locale: { type: String, enum: SURVEY_LOCALES, default: 'fr' },
    questions: { type: Schema.Types.Mixed, default: () => [] },
    status: { type: String, enum: SURVEY_STATUSES, default: 'draft' },
    publishedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, updatedAt: -1 }); // a brand's surveys
schema.index({ seriesId: 1, version: 1 }, { unique: true }); // one doc per version; also stops two racing "revise" calls

if (mongoose.models.EngagementSurvey) mongoose.deleteModel('EngagementSurvey');
export const EngagementSurvey: Model<EngagementSurveyDoc> = mongoose.model<EngagementSurveyDoc>('EngagementSurvey', schema);
