import mongoose, { Model, Schema, Types } from 'mongoose';

export interface SpaceZoneDoc {
  _id: Types.ObjectId;
  storeId: Types.ObjectId;
  name: string;
  description?: string;
  color?: string; // For map / visual floor plan
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<SpaceZoneDoc>(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 300 },
    color: { type: String, trim: true, maxlength: 30 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

schema.index({ storeId: 1, order: 1 });

if (mongoose.models.SpaceZone) mongoose.deleteModel('SpaceZone');
export const SpaceZone: Model<SpaceZoneDoc> = mongoose.model<SpaceZoneDoc>('SpaceZone', schema);

export function toPublicSpaceZone(doc: SpaceZoneDoc) {
  return {
    id: String(doc._id),
    storeId: String(doc.storeId),
    name: doc.name,
    description: doc.description ?? null,
    color: doc.color ?? null,
    order: doc.order,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
