import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * Days a promoter said ahead of time they cannot work (exams, a trip, a family event), from their Missions page.
 * Project managers do not get them as free promoters on those days, and cannot add them to a mission then. PMs see
 * the dates only; the note is the promoter's own.
 */
export interface TeamUnavailabilityDoc {
  _id: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** First and last day, inclusive, UTC midnight like the assignments' days. */
  startsAt: Date;
  endsAt: Date;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamUnavailabilityDoc>(
  {
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 120 },
  },
  { timestamps: true },
);

schema.index({ promoterId: 1, endsAt: 1 }); // a promoter's coming periods
schema.index({ startsAt: 1, endsAt: 1 }); // who is unavailable on a period

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamUnavailability) mongoose.deleteModel('TeamUnavailability');
export const TeamUnavailability: Model<TeamUnavailabilityDoc> = mongoose.model<TeamUnavailabilityDoc>('TeamUnavailability', schema);
