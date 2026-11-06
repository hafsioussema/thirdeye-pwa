import mongoose, { Model, Schema, Types } from 'mongoose';
import { ABSENCE_REASONS, type AbsenceReason } from '@/lib/teams/attendance';

/**
 * A promoter tells their project manager, ahead of time or on the day, that they cannot come on one day of an
 * assignment. The PM is notified at once and can hand the day to someone else. One per assignment and day.
 */
export interface TeamAbsenceDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  /** Copied from the assignment: the PM's view is one indexed query (the module's scope rule). */
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** UTC midnight, like the assignment's days. */
  day: Date;
  reason: AbsenceReason;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamAbsenceDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    reason: { type: String, enum: ABSENCE_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true },
);

schema.index({ assignmentId: 1, day: 1 }, { unique: true });
schema.index({ projectManagerId: 1, day: -1 });

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamAbsence) mongoose.deleteModel('TeamAbsence');
export const TeamAbsence: Model<TeamAbsenceDoc> = mongoose.model<TeamAbsenceDoc>('TeamAbsence', schema);
