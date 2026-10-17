import { Schema, model, models, type Document, type Types } from 'mongoose';

export const ApplicationStatus = {
  APPLIED: 'APPLIED',
  SHORTLISTED: 'SHORTLISTED',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
} as const;

export type ApplicationStatusKey = keyof typeof ApplicationStatus;

type ScoreContribution = {
  criterion: string;
  weight: number;
  value: number;
  contribution: number;
};

export type ApplicationDoc = Document<Types.ObjectId> & {
  offerId: Types.ObjectId;
  applicantId: Types.ObjectId;
  status: ApplicationStatusKey;
  message: string;
  score: number;
  scoreBreakdown: ScoreContribution[];
  rulesVersion: number;
  decidedAt: Date | null;
  decidedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
};

const scoreContributionSchema = new Schema<ScoreContribution>(
  {
    criterion: { type: String, required: true },
    weight: { type: Number, required: true },
    value: { type: Number, required: true },
    contribution: { type: Number, required: true },
  },
  { _id: false },
);

const applicationSchema = new Schema<ApplicationDoc>(
  {
    offerId: { type: Schema.Types.ObjectId, ref: 'JobOffer', required: true },
    applicantId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: Object.values(ApplicationStatus),
      required: true,
      default: ApplicationStatus.APPLIED,
    },
    message: { type: String, maxlength: 1000, default: '' },
    score: { type: Number, required: true, min: 0, max: 100 },
    scoreBreakdown: { type: [scoreContributionSchema], default: [] },
    rulesVersion: { type: Number, required: true, default: 1 },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

// Index unique pour empêcher les doublons
applicationSchema.index({ offerId: 1, applicantId: 1 }, { unique: true });

// Index pour les recherches par offre triées par score
applicationSchema.index({ offerId: 1, score: -1, createdAt: 1 });

// Index pour les recherches par candidat
applicationSchema.index({ applicantId: 1, createdAt: -1 });

export const Application = models.Application ?? model<ApplicationDoc>('Application', applicationSchema);
