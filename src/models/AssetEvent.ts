import mongoose, { Model, Schema, Types } from 'mongoose';
import { ASSET_CONDITIONS, ASSET_STATUSES, type AssetCondition, type AssetStatus } from '@/lib/logistics/schemas';

type Where = { status: AssetStatus; placeId?: Types.ObjectId | null };

/** One line of an asset's passport: created, moved (with where from and where to) or a new condition. Never edited. */
export interface AssetEventDoc {
  _id: Types.ObjectId;
  assetId: Types.ObjectId;
  companyId: Types.ObjectId;
  type: 'created' | 'moved' | 'condition';
  from?: Where | null;
  to?: Where | null;
  condition?: AssetCondition | null;
  note: string;
  /** Where the phone was when the piece was scanned, only if the person agreed. */
  gps?: { lat: number; lng: number; accuracy?: number } | null;
  by: Types.ObjectId;
  at: Date;
}

const where = { _id: false, status: { type: String, enum: ASSET_STATUSES }, placeId: { type: Schema.Types.ObjectId, default: null } };

const schema = new Schema<AssetEventDoc>({
  assetId: { type: Schema.Types.ObjectId, ref: 'Asset', required: true },
  companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['created', 'moved', 'condition'], required: true },
  from: { type: where, default: null },
  to: { type: where, default: null },
  condition: { type: String, enum: ASSET_CONDITIONS, default: null },
  note: { type: String, trim: true, maxlength: 280, default: '' },
  gps: {
    type: { _id: false, lat: { type: Number, min: -90, max: 90 }, lng: { type: Number, min: -180, max: 180 }, accuracy: Number },
    default: null,
  },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, required: true, default: () => new Date() },
});

schema.index({ assetId: 1, at: -1 }); // a passport, latest first

if (mongoose.models.AssetEvent) mongoose.deleteModel('AssetEvent');
export const AssetEvent: Model<AssetEventDoc> = mongoose.model<AssetEventDoc>('AssetEvent', schema);
