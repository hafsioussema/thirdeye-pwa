import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A Sales Promoter working in a Project Manager's team for a period of whole days.
 * Days are stored as UTC midnight; `endsAt` is the last working day (inclusive).
 * The status is computed from the dates (`statusOf` in src/lib/teams/days.ts), only the manual outcomes are stored.
 */
export interface TeamAssignmentDoc {
  _id: Types.ObjectId;
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  /** Free text until stands exist in the backend. */
  place?: string;
  /** Set when the PM ends an active assignment early (endsAt is moved to that day). */
  endedAt?: Date | null;
  /** Set when the PM cancels an assignment before it starts. Cancelled rows never block other assignments. */
  cancelledAt?: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamAssignmentDoc>(
  {
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    place: { type: String, trim: true, maxlength: 120 },
    endedAt: { type: Date },
    cancelledAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ projectManagerId: 1, startsAt: -1 }); // a PM's team
schema.index({ promoterId: 1, startsAt: 1 }); // conflict checks

export const TeamAssignment: Model<TeamAssignmentDoc> =
  (mongoose.models.TeamAssignment as Model<TeamAssignmentDoc>) ?? mongoose.model<TeamAssignmentDoc>('TeamAssignment', schema);
