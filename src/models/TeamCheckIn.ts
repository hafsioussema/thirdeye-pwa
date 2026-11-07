import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A promoter's arrival on one day of a team assignment, sent from their phone on site (Missions). One per assignment
 * and day. The position itself is never stored: only how far it was from the stand's pin, and whether that is on site.
 */
export interface TeamCheckInDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  /** Copied from the assignment, so a PM's attendance is one indexed query (the scope rule of the module). */
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** The working day, UTC midnight like the assignment's days. */
  day: Date;
  at: Date;
  /** When the promoter checked out at the end of the shift; null while they are on site. */
  leftAt?: Date | null;
  /** Taken on the phone without a network and sent later: `at` / `leftAt` are the phone's times, checked by the server. */
  offline?: boolean;
  /** Metres from the stand's pin; null when the promoter did not share a position or the stand has no pin. */
  distanceM?: number | null;
  /** The phone's accuracy, metres. */
  accuracyM?: number | null;
  /** Close enough to the pin (src/lib/teams/attendance.ts, ON_SITE_M); null when unknown. */
  onSite?: boolean | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamCheckInDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    at: { type: Date, required: true },
    leftAt: { type: Date },
    offline: { type: Boolean },
    distanceM: { type: Number, min: 0 },
    accuracyM: { type: Number, min: 0 },
    onSite: { type: Boolean },
  },
  { timestamps: true },
);

schema.index({ assignmentId: 1, day: 1 }, { unique: true }); // one check-in per assignment and day
schema.index({ projectManagerId: 1, day: -1 }); // a PM's attendance
schema.index({ promoterId: 1, day: -1 }); // a promoter's history

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamCheckIn) mongoose.deleteModel('TeamCheckIn');
export const TeamCheckIn: Model<TeamCheckInDoc> = mongoose.model<TeamCheckInDoc>('TeamCheckIn', schema);
