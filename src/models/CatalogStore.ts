import mongoose, { Model, Schema, Types } from 'mongoose';

/** How a 3D scan sits in the store: turned so its "up" is up, scaled to metres, moved so the floor is at 0. */
export interface ScanTransform {
  /** Which axis of the scan file points up. */
  up: 'y' | 'z' | '-y';
  yaw: number;
  scale: number;
  x: number;
  y: number;
  z: number;
}

export interface StoreScanDoc {
  url: string;
  format: 'spz' | 'ply' | 'splat' | 'ksplat' | 'glb';
  size: number;
  uploadedAt: Date;
  uploadedBy: Types.ObjectId;
  transform: ScanTransform;
}

/** Where a stand is inside the scan (scene metres, after the transform), by stand key ("aisle 7"). */
export interface ScanSpotDoc {
  key: string;
  x: number;
  z: number;
  yaw: number;
}

export type StandTemplate = 'counter' | 'island' | 'totem' | 'endcap' | 'popup' | 'telecom';

/**
 * A stand added to the store from a template, customised (name, tagline, brand colours, logo). Promoters whose
 * assignment place has the same name ("Aisle 7") stand on it.
 */
export interface StandConfigDoc {
  _id: Types.ObjectId;
  /** `standKey(name)`: matches assignment places whatever the spelling. */
  key: string;
  name: string;
  template: StandTemplate;
  tagline?: string;
  /** Brand colours, "#RRGGBB". */
  primary: string;
  accent: string;
  logoUrl?: string;
  /** Where it is on the drawn store's plan (0 to 1, like an assignment's floorSpot). In the scan: `scanSpots`. */
  spot?: { x: number; y: number } | null;
}

/**
 * A store in the shared catalog: any Project Manager can add a real store found on the map, every PM sees it on their
 * Team map and can walk in it. Teams, assignments and visits stay private to each PM. Optionally a 3D scan of the
 * real store (Vercel Blob), walked in instead of the drawn store.
 */
export interface StoreDoc {
  _id: Types.ObjectId;
  /** Same identity as assignments use: name and pin (`storeKeyOf`). */
  key: string;
  name: string;
  location: { lat: number; lng: number };
  footprint?: [number, number][] | null;
  address?: string;
  /** The OpenStreetMap object the store was found as. */
  osmType?: 'node' | 'way' | 'relation';
  osmId?: number;
  scan?: StoreScanDoc | null;
  scanSpots: ScanSpotDoc[];
  stands: StandConfigDoc[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<StoreDoc>(
  {
    key: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    location: { lat: { type: Number, required: true, min: -90, max: 90 }, lng: { type: Number, required: true, min: -180, max: 180 } },
    footprint: { type: [[Number]], default: undefined },
    address: { type: String, trim: true, maxlength: 200 },
    osmType: { type: String, enum: ['node', 'way', 'relation'] },
    osmId: { type: Number },
    scan: {
      type: {
        _id: false,
        url: { type: String, required: true, maxlength: 500 },
        format: { type: String, enum: ['spz', 'ply', 'splat', 'ksplat', 'glb'], required: true },
        size: { type: Number, required: true },
        uploadedAt: { type: Date, required: true },
        uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        transform: {
          _id: false,
          up: { type: String, enum: ['y', 'z', '-y'], default: 'y' },
          yaw: { type: Number, default: 0 },
          scale: { type: Number, default: 1 },
          x: { type: Number, default: 0 },
          y: { type: Number, default: 0 },
          z: { type: Number, default: 0 },
        },
      },
      default: undefined,
    },
    scanSpots: { type: [{ _id: false, key: { type: String, maxlength: 120 }, x: Number, z: Number, yaw: Number }], default: [] },
    stands: {
      type: [
        {
          key: { type: String, required: true, maxlength: 60 },
          name: { type: String, required: true, trim: true, maxlength: 60 },
          template: { type: String, enum: ['counter', 'island', 'totem', 'endcap', 'popup', 'telecom'], required: true },
          tagline: { type: String, trim: true, maxlength: 80 },
          primary: { type: String, required: true, match: /^#[0-9a-f]{6}$/i },
          accent: { type: String, required: true, match: /^#[0-9a-f]{6}$/i },
          logoUrl: { type: String, maxlength: 500 },
          spot: { type: { _id: false, x: { type: Number, min: 0, max: 1 }, y: { type: Number, min: 0, max: 1 } }, default: undefined },
        },
      ],
      default: [],
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ key: 1 }, { unique: true });

if (mongoose.models.CatalogStore) mongoose.deleteModel('CatalogStore');
export const Store: Model<StoreDoc> = mongoose.model<StoreDoc>('CatalogStore', schema);
