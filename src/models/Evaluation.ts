import mongoose, { Model, Schema, Types } from 'mongoose';

/** A project manager's evaluation of a promoter for one finished assignment. Feeds the promoter's stats and level. */
export interface EvaluationDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** 1 to 5. */
  rating: number;
  attended: boolean;
  onTime: boolean;
  incidents: number;
  /** Hours worked on this assignment (0 when the promoter did not come). */
  hours: number;
  comment?: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EvaluationDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    attended: { type: Boolean, required: true },
    onTime: { type: Boolean, required: true },
    incidents: { type: Number, required: true, min: 0, max: 20 },
    hours: { type: Number, required: true, min: 0, max: 2000 },
    comment: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

schema.index({ assignmentId: 1 }, { unique: true }); // one evaluation per assignment
schema.index({ promoterId: 1 }); // a promoter's stats

// Re-register on every evaluation of this module (same as TeamAssignment): with `next dev` hot reload, a cached model
// keeps an old schema and silently drops fields. In production the module is evaluated once, so nothing changes there.
if (mongoose.models.Evaluation) mongoose.deleteModel('Evaluation');
export const Evaluation: Model<EvaluationDoc> = mongoose.model<EvaluationDoc>('Evaluation', schema);
