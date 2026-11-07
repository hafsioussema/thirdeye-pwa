import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A promoter who cannot work one day of their mission asks a colleague of the same team to take it. The colleague
 * accepts or declines; once accepted, the project manager approves (the day moves to the colleague: a one-day mission
 * for them, the day taken out of the asker's mission) or refuses.
 * - `asked`: waiting for the colleague; `accepted`: waiting for the PM;
 * - `declined` (colleague), `refused` (PM), `cancelled` (asker), `approved` (done);
 * - `expired`: still open when it stopped making sense (the day is over, or no longer in the asker's mission).
 */
export const SWAP_STATUSES = ['asked', 'accepted', 'declined', 'refused', 'cancelled', 'approved', 'expired'] as const;
export type SwapStatus = (typeof SWAP_STATUSES)[number];
export const OPEN_SWAP: SwapStatus[] = ['asked', 'accepted'];

export interface TeamSwapDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  /** Copied from the assignment: the PM's requests are one indexed query (the module's scope rule). */
  projectManagerId: Types.ObjectId;
  fromId: Types.ObjectId;
  toId: Types.ObjectId;
  /** The day to hand over, UTC midnight. */
  day: Date;
  note?: string;
  status: SwapStatus;
  answeredAt?: Date | null;
  decidedAt?: Date | null;
  /** The colleague's one-day mission, once approved. */
  newAssignmentId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamSwapDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fromId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    toId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 200 },
    status: { type: String, enum: SWAP_STATUSES, required: true, default: 'asked' },
    answeredAt: Date,
    decidedAt: Date,
    newAssignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment' },
  },
  { timestamps: true },
);

// One open request per mission day.
schema.index({ assignmentId: 1, day: 1 }, { unique: true, partialFilterExpression: { status: { $in: OPEN_SWAP } } });
schema.index({ projectManagerId: 1, status: 1, day: 1 });
schema.index({ fromId: 1, createdAt: -1 });
schema.index({ toId: 1, createdAt: -1 });

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamSwap) mongoose.deleteModel('TeamSwap');
export const TeamSwap: Model<TeamSwapDoc> = mongoose.model<TeamSwapDoc>('TeamSwap', schema);
