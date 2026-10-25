import mongoose, { Model, Schema, Types } from 'mongoose';

export type StoreType = 'HYPERMARKET' | 'SUPERMARKET' | 'MALL';

export interface StoreDoc {
  _id: Types.ObjectId;
  name: string;
  chain: string;
  type: StoreType;
  ownerId: Types.ObjectId; // User with role HYPERMARKET
  address: {
    street: string;
    city: string;
    postalCode: string;
    country: string;
  };
  location: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  openingHours: string;
  photos: string[];
  contactEmail: string;
  contactPhone: string;
  isActive: boolean;
  floorPlan?: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<StoreDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    chain: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: ['HYPERMARKET', 'SUPERMARKET', 'MALL'], required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    address: {
      street: { type: String, required: true, trim: true, maxlength: 200 },
      city: { type: String, required: true, trim: true, maxlength: 100 },
      postalCode: { type: String, required: true, trim: true, maxlength: 20 },
      country: { type: String, required: true, trim: true, default: 'Tunisie', maxlength: 60 },
    },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    openingHours: { type: String, required: true, trim: true, maxlength: 150 },
    photos: { type: [String], default: [] },
    contactEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
    contactPhone: { type: String, required: true, trim: true, maxlength: 30 },
    isActive: { type: Boolean, default: true },
    floorPlan: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true },
);

schema.index({ location: '2dsphere' });
schema.index({ 'address.city': 1, isActive: 1 });

if (mongoose.models.Store) mongoose.deleteModel('Store');
export const Store: Model<StoreDoc> = mongoose.model<StoreDoc>('Store', schema);

export function toPublicStore(doc: StoreDoc) {
  return {
    id: String(doc._id),
    name: doc.name,
    chain: doc.chain,
    type: doc.type,
    ownerId: String(doc.ownerId),
    address: {
      street: doc.address.street,
      city: doc.address.city,
      postalCode: doc.address.postalCode,
      country: doc.address.country,
    },
    location: {
      lng: doc.location.coordinates[0],
      lat: doc.location.coordinates[1],
    },
    openingHours: doc.openingHours,
    photos: doc.photos,
    contactEmail: doc.contactEmail,
    contactPhone: doc.contactPhone,
    isActive: doc.isActive,
    floorPlan: doc.floorPlan ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
