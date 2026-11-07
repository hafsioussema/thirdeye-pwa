import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A project manager approved one promoter's hours for one week (Monday to Sunday): what gets paid. The days and their
 * minutes are copied at that moment, so a later change to a check-in never changes what was approved. While a week
 * is approved its days cannot be corrected; the PM reopens it first (the document is deleted). One per PM, promoter
 * and week.
 */
export interface TeamTimesheetDoc {
  _id: Types.ObjectId;
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** The Monday of the week, UTC midnight. */
  week: Date;
  totalMin: number;
  days: { assignmentId: Types.ObjectId; day: Date; workedMin: number; fixed: boolean }[];
  approvedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamTimesheetDoc>(
  {
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    week: { type: Date, required: true },
    totalMin: { type: Number, required: true, min: 0 },
    days: {
      type: [{ _id: false, assignmentId: { type: Schema.Types.ObjectId, required: true }, day: { type: Date, required: true }, workedMin: { type: Number, required: true, min: 0 }, fixed: { type: Boolean, default: false } }],
      default: [],
    },
    approvedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

schema.index({ projectManagerId: 1, promoterId: 1, week: 1 }, { unique: true });
schema.index({ projectManagerId: 1, week: -1 });
schema.index({ promoterId: 1, week: -1 });

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamTimesheet) mongoose.deleteModel('TeamTimesheet');
export const TeamTimesheet: Model<TeamTimesheetDoc> = mongoose.model<TeamTimesheetDoc>('TeamTimesheet', schema);
