import mongoose, { Model, Schema, Types } from 'mongoose';

export interface SpaceOfferDoc {
  _id: Types.ObjectId;
  spaceId: Types.ObjectId;
  storeId: Types.ObjectId; // Denormalized for fast queries
  title: string;
  description?: string;
  pricePerDay: number; // in TND
  pricePerWeek?: number | null;
  pricePerCampaign?: number | null;
  minDurationDays: number;
  maxDurationDays?: number | null;
  restrictions: string[]; // e.g. ["Pas d'alcool", "Pas de cuisson sonore"]
  isPublished: boolean;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<SpaceOfferDoc>(
  {
    spaceId: { type: Schema.Types.ObjectId, ref: 'PromotionSpace', required: true, index: true },
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000 },
    pricePerDay: { type: Number, required: true, min: 1 },
    pricePerWeek: { type: Number, min: 1 },
    pricePerCampaign: { type: Number, min: 1 },
    minDurationDays: { type: Number, default: 1, min: 1 },
    maxDurationDays: { type: Number, min: 1 },
    restrictions: { type: [String], default: [] },
    archivedAt: { type: Date, default: null },
    isPublished: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

schema.index({ storeId: 1, isPublished: 1 });
schema.index({ pricePerDay: 1 });

if (mongoose.models.SpaceOffer) mongoose.deleteModel('SpaceOffer');
export const SpaceOffer: Model<SpaceOfferDoc> = mongoose.model<SpaceOfferDoc>('SpaceOffer', schema);

export function toPublicSpaceOffer(doc: SpaceOfferDoc) {
  return {
    id: String(doc._id),
    spaceId: String(doc.spaceId),
    storeId: String(doc.storeId),
    title: doc.title,
    description: doc.description ?? null,
    pricePerDay: doc.pricePerDay,
    pricePerWeek: doc.pricePerWeek ?? null,
    pricePerCampaign: doc.pricePerCampaign ?? null,
    minDurationDays: doc.minDurationDays,
    maxDurationDays: doc.maxDurationDays ?? null,
    restrictions: doc.restrictions,
    isPublished: doc.isPublished,
    archivedAt: doc.archivedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
