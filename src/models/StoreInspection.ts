import mongoose, { Model, Schema, Types } from 'mongoose';

/** One check of a stand during a store visit: each item is "ok", "issue", or not checked (null). */
export type CheckValue = 'ok' | 'issue' | null;
export interface StandCheckDoc {
  /** The stand, as the assignments name it ("Aisle 7"); null for promoters with no place given. */
  place: string | null;
  checks: { stand: CheckValue; stock: CheckValue; signage: CheckValue; promoter: CheckValue };
  note?: string;
  /** Who worked on the stand that day (from the PM's own assignments, never from the request). */
  promoterIds: Types.ObjectId[];
  /**
   * "There and in uniform", person by person (only people of `promoterIds`). `checks.promoter` then holds the stand's
   * summary (issue if anyone has one), so visits saved before this field read the same.
   */
  promoterChecks?: { promoterId: Types.ObjectId; value: CheckValue }[];
}

/**
 * A Project Manager's inspection of one team store on one day (the "manager's round" in the 3D walk-through).
 * One per PM, store and day: saving again the same day updates it.
 */
export interface StoreInspectionDoc {
  _id: Types.ObjectId;
  projectManagerId: Types.ObjectId;
  storeName: string;
  location: { lat: number; lng: number };
  /** The day visited, UTC midnight. */
  day: Date;
  visitedAt: Date;
  stands: StandCheckDoc[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const check = { type: String, enum: ['ok', 'issue', null], default: null };

const schema = new Schema<StoreInspectionDoc>(
  {
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    storeName: { type: String, required: true, trim: true, maxlength: 80 },
    location: { lat: { type: Number, required: true, min: -90, max: 90 }, lng: { type: Number, required: true, min: -180, max: 180 } },
    day: { type: Date, required: true },
    visitedAt: { type: Date, required: true },
    stands: {
      type: [
        {
          _id: false,
          place: { type: String, default: null, maxlength: 120 },
          checks: { _id: false, stand: check, stock: check, signage: check, promoter: check },
          note: { type: String, trim: true, maxlength: 280 },
          promoterIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
          promoterChecks: { type: [{ _id: false, promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, value: check }], default: undefined },
        },
      ],
      default: [],
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ projectManagerId: 1, day: -1 }); // a PM's reports, latest first
// One inspection per PM, store and day (saving again updates it).
schema.index({ projectManagerId: 1, day: 1, storeName: 1, 'location.lat': 1, 'location.lng': 1 }, { unique: true });

if (mongoose.models.StoreInspection) mongoose.deleteModel('StoreInspection');
export const StoreInspection: Model<StoreInspectionDoc> = mongoose.model<StoreInspectionDoc>('StoreInspection', schema);
