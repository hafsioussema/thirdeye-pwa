import mongoose, { Model, Schema, Types } from 'mongoose';

export const STOCK_LEVELS = ['ok', 'low', 'out'] as const;
export type StockLevel = (typeof STOCK_LEVELS)[number];

/**
 * A promoter's report of one working day on their stand, written from their phone at the end of the day: how many
 * shoppers they spoke to, samples given, units sold, the stock left and a note. Their project manager reads it in
 * Reports and is told at once when the stock runs low. One per assignment and day, editable for a few days.
 */
export interface TeamDayReportDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  /** Copied from the assignment: the PM's reports are one indexed query (the module's scope rule). */
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** UTC midnight, like the assignment's days. */
  day: Date;
  contacts: number;
  samples: number;
  sales: number;
  stock: StockLevel;
  note?: string;
  /** The mission's daily goals when the report was written: a later change of goal never rewrites past days. */
  goals?: { sales?: number | null; contacts?: number | null } | null;
  createdAt: Date;
  updatedAt: Date;
}

const count = { type: Number, required: true, min: 0, max: 100_000 };
const schema = new Schema<TeamDayReportDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    contacts: count,
    samples: count,
    sales: count,
    stock: { type: String, enum: STOCK_LEVELS, required: true },
    note: { type: String, trim: true, maxlength: 500 },
    goals: { type: { _id: false, sales: { type: Number, min: 0 }, contacts: { type: Number, min: 0 } }, default: undefined },
  },
  { timestamps: true },
);

schema.index({ assignmentId: 1, day: 1 }, { unique: true });
schema.index({ projectManagerId: 1, day: -1 });
schema.index({ promoterId: 1, day: -1 });

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamDayReport) mongoose.deleteModel('TeamDayReport');
export const TeamDayReport: Model<TeamDayReportDoc> = mongoose.model<TeamDayReportDoc>('TeamDayReport', schema);
