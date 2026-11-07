import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * The project manager's correction of the time a promoter worked on one day of an assignment: a forgotten check-out,
 * a phone that died, a check-in that never reached the server. It replaces the time from the check-in and check-out
 * for the hours that get approved and paid; the check-in itself is never changed. One per assignment and day, always
 * with the reason, so the promoter and payroll can see why.
 */
export interface TeamHoursFixDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  /** Copied from the assignment: the PM's hours are one indexed query (the module's scope rule). */
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** UTC midnight, like the assignment's days. */
  day: Date;
  /** Minutes worked that day, as the PM sets them. */
  workedMin: number;
  note: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamHoursFixDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    workedMin: { type: Number, required: true, min: 0, max: 24 * 60 },
    note: { type: String, required: true, trim: true, maxlength: 200 },
  },
  { timestamps: true },
);

schema.index({ assignmentId: 1, day: 1 }, { unique: true });
schema.index({ projectManagerId: 1, day: -1 });
schema.index({ promoterId: 1, day: -1 });

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamHoursFix) mongoose.deleteModel('TeamHoursFix');
export const TeamHoursFix: Model<TeamHoursFixDoc> = mongoose.model<TeamHoursFixDoc>('TeamHoursFix', schema);
