import mongoose, { Model, Schema, Types } from 'mongoose';
import { ASSET_CONDITIONS, ASSET_STATUSES, type AssetCondition, type AssetStatus } from '@/lib/logistics/schemas';

type Where = { status: AssetStatus; placeId?: Types.ObjectId | null };
export const ASSET_EVENT_TYPES = ['created', 'moved', 'condition', 'retired', 'undone'] as const;
export type AssetEventType = (typeof ASSET_EVENT_TYPES)[number];

/**
 * One line of an asset's passport, never edited: created, moved (where from, where to), a new condition, retired from
 * the fleet, or a move undone (moved back). `batchId` ties the moves of one scan session together, so the session can be
 * undone and a session re-sent after being offline is not applied twice.
 */
export interface AssetEventDoc {
  _id: Types.ObjectId;
  assetId: Types.ObjectId;
  companyId: Types.ObjectId;
  type: AssetEventType;
  batchId?: string | null;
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
  type: { type: String, enum: ASSET_EVENT_TYPES, required: true },
  batchId: { type: String, default: null },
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
schema.index({ companyId: 1, batchId: 1 }, { partialFilterExpression: { batchId: { $type: 'string' } } }); // a scan session

if (mongoose.models.AssetEvent) mongoose.deleteModel('AssetEvent');
export const AssetEvent: Model<AssetEventDoc> = mongoose.model<AssetEventDoc>('AssetEvent', schema);
