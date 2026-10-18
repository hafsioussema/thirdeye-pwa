import mongoose, { Model, Schema, Types } from 'mongoose';

export const ALLOWED_ACTIVITIES = [
  'DEGUSTATION',
  'VENTE_DIRECTE',
  'ANIMATION',
  'LANCEMENT_PRODUIT',
  'STREET_MARKETING',
] as const;

export type AllowedActivity = (typeof ALLOWED_ACTIVITIES)[number];

export interface PromotionSpaceDoc {
  _id: Types.ObjectId;
  storeId: Types.ObjectId;
  zoneId: Types.ObjectId;
  name: string;
  surfaceArea: number; // in square meters (m²)
  agentCapacity: number; // Max promoters on stand
  allowedActivities: AllowedActivity[];
  equipmentProvided: string[]; // e.g. ["Prise électrique", "Comptoir", "Wifi"]
  photos: string[];
  locationDetails?: string;
  floorSpot?: { x: number; y: number } | null; // Normalized 0..1 for 2D/3D visual plans
  dimensions?: {
    widthM: number;
    depthM: number;
    rotationDeg?: number;
  } | null;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<PromotionSpaceDoc>(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    zoneId: { type: Schema.Types.ObjectId, ref: 'SpaceZone', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    surfaceArea: { type: Number, required: true, min: 0.5, max: 500 },
    agentCapacity: { type: Number, required: true, min: 1, max: 50, default: 2 },
    allowedActivities: {
      type: [String],
      enum: ALLOWED_ACTIVITIES,
      default: ['ANIMATION', 'VENTE_DIRECTE'],
    },
    equipmentProvided: { type: [String], default: [] },
    photos: { type: [String], default: [] },
    locationDetails: { type: String, trim: true, maxlength: 250 },
    floorSpot: {
      type: {
        _id: false,
        x: { type: Number, min: 0, max: 1 },
        y: { type: Number, min: 0, max: 1 },
      },
      default: undefined,
    },
    dimensions: {
      type: {
        _id: false,
        widthM: { type: Number, min: 0.5 },
        depthM: { type: Number, min: 0.5 },
        rotationDeg: { type: Number, default: 0 },
      },
      default: undefined,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'MAINTENANCE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
  },
  { timestamps: true },
);

schema.index({ storeId: 1, status: 1 });

if (mongoose.models.PromotionSpace) mongoose.deleteModel('PromotionSpace');
export const PromotionSpace: Model<PromotionSpaceDoc> = mongoose.model<PromotionSpaceDoc>(
  'PromotionSpace',
  schema,
);

export function toPublicPromotionSpace(doc: PromotionSpaceDoc) {
  const defaultW = Math.round(Math.min(4.5, Math.max(2.4, Math.sqrt(doc.surfaceArea) * 1.05)) * 10) / 10;
  const defaultD = Math.round(Math.min(3.5, Math.max(1.8, doc.surfaceArea / defaultW)) * 10) / 10;
  const dimensions = doc.dimensions
    ? {
        widthM: doc.dimensions.widthM,
        depthM: doc.dimensions.depthM,
        rotationDeg: doc.dimensions.rotationDeg ?? 0,
      }
    : {
        widthM: defaultW,
        depthM: defaultD,
        rotationDeg: 0,
      };

  return {
    id: String(doc._id),
    storeId: String(doc.storeId),
    zoneId: String(doc.zoneId),
    name: doc.name,
    surfaceArea: doc.surfaceArea,
    agentCapacity: doc.agentCapacity,
    allowedActivities: doc.allowedActivities,
    equipmentProvided: [...(doc.equipmentProvided ?? [])],
    photos: [...(doc.photos ?? [])],
    locationDetails: doc.locationDetails ?? null,
    floorSpot: doc.floorSpot ? { x: doc.floorSpot.x, y: doc.floorSpot.y } : null,
    dimensions,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
