import mongoose, { Model, Schema, Types } from 'mongoose';

export const BRIEF_TARGETS = ['team', 'store', 'promoter'] as const;
export type BriefTarget = (typeof BRIEF_TARGETS)[number];

/**
 * A brief from a Project Manager to their promoters ("Put the new range forward today"): to the whole team, the
 * promoters of one store, or one promoter. The recipients are fixed when it is sent (who works for the PM then), each
 * with when they read it and their one reply.
 */
export interface TeamBriefDoc {
  _id: Types.ObjectId;
  projectManagerId: Types.ObjectId;
  target: BriefTarget;
  /** For a store brief: the store as the assignments name and pin it. */
  storeName?: string;
  text: string;
  recipients: { promoterId: Types.ObjectId; readAt?: Date | null; reply?: string; repliedAt?: Date | null }[];
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamBriefDoc>(
  {
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    target: { type: String, enum: BRIEF_TARGETS, required: true },
    storeName: { type: String, trim: true, maxlength: 80 },
    text: { type: String, required: true, trim: true, maxlength: 500 },
    recipients: {
      type: [{ _id: false, promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, readAt: Date, reply: { type: String, trim: true, maxlength: 300 }, repliedAt: Date }],
      default: [],
    },
  },
  { timestamps: true },
);

schema.index({ projectManagerId: 1, createdAt: -1 }); // a PM's briefs
schema.index({ 'recipients.promoterId': 1, createdAt: -1 }); // a promoter's briefs

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamBrief) mongoose.deleteModel('TeamBrief');
export const TeamBrief: Model<TeamBriefDoc> = mongoose.model<TeamBriefDoc>('TeamBrief', schema);
