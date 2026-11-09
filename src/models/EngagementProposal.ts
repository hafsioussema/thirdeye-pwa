import mongoose, { Model, Schema, Types } from 'mongoose';
import type { Question } from '@/lib/engagement/survey-schema';

export const PROPOSAL_KINDS = ['survey_question', 'incentive_variant', 'note'] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];
export const PROPOSAL_STATUSES = ['proposed', 'accepted', 'dismissed', 'stale'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/**
 * A change the analyst SUGGESTS. It never touches a real record: a manager accepts it through a separate authenticated
 * action, which re-checks the target and only ever creates a new DRAFT (a survey version or an offer).
 */
export interface EngagementProposalDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  runId: Types.ObjectId;
  kind: ProposalKind;
  title: string;
  rationale: string;
  /** Session ids / figures the suggestion rests on. */
  evidence: string[];
  /** survey_question: the survey version this was written against and the question to add. */
  surveyId?: Types.ObjectId | null;
  question?: Question | null;
  /** incentive_variant: the offer it was written against and the changed terms of the new draft. */
  incentiveId?: Types.ObjectId | null;
  variant?: { title?: string; discount?: number; maxQuantity?: number } | null;
  status: ProposalStatus;
  /** What accepting created. */
  createdRef?: { kind: 'survey' | 'incentive'; id: Types.ObjectId } | null;
  decidedBy?: Types.ObjectId | null;
  decidedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementProposalDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    runId: { type: Schema.Types.ObjectId, ref: 'EngagementAiRun', required: true },
    kind: { type: String, enum: PROPOSAL_KINDS, required: true },
    title: { type: String, required: true, maxlength: 140 },
    rationale: { type: String, required: true, maxlength: 800 },
    evidence: { type: [String], default: [] },
    surveyId: { type: Schema.Types.ObjectId, default: null },
    question: { type: Schema.Types.Mixed, default: null },
    incentiveId: { type: Schema.Types.ObjectId, default: null },
    variant: { type: Schema.Types.Mixed, default: null },
    status: { type: String, enum: PROPOSAL_STATUSES, default: 'proposed' },
    createdRef: { type: Schema.Types.Mixed, default: null },
    decidedBy: { type: Schema.Types.ObjectId, default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, status: 1, createdAt: -1 });
schema.index({ runId: 1 });

if (mongoose.models.EngagementProposal) mongoose.deleteModel('EngagementProposal');
export const EngagementProposal: Model<EngagementProposalDoc> = mongoose.model<EngagementProposalDoc>('EngagementProposal', schema);
