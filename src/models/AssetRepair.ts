import mongoose, { Model, Schema, Types } from 'mongoose';
import { REPAIR_STATUSES, type RepairStatus } from '@/lib/logistics/schemas';

/**
 * A repair file (lot 6): what is wrong with a piece, who repairs it, what it costs and how it ended. Opened by hand from
 * the passport, or by itself when a piece comes back damaged from a return (`orderId`).
 */
export interface AssetRepairDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  assetId: Types.ObjectId;
  orderId?: Types.ObjectId | null;
  status: RepairStatus;
  problem: string;
  photoId?: Types.ObjectId | null;
  repairer: string;
  costCents?: number | null;
  note: string;
  openedAt: Date;
  closedAt?: Date | null;
}

const schema = new Schema<AssetRepairDoc>({
  companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assetId: { type: Schema.Types.ObjectId, ref: 'Asset', required: true },
  orderId: { type: Schema.Types.ObjectId, ref: 'LogisticsOrder', default: null },
  status: { type: String, enum: REPAIR_STATUSES, default: 'todo' },
  problem: { type: String, trim: true, maxlength: 280, required: true },
  photoId: { type: Schema.Types.ObjectId, ref: 'LogisticsPhoto', default: null },
  repairer: { type: String, trim: true, maxlength: 80, default: '' },
  costCents: { type: Number, min: 0, default: null },
  note: { type: String, trim: true, maxlength: 280, default: '' },
  openedAt: { type: Date, required: true, default: () => new Date() },
  closedAt: { type: Date, default: null },
});

schema.index({ companyId: 1, status: 1, openedAt: -1 }); // a brand's repairs
schema.index({ assetId: 1, openedAt: -1 }); // a piece's repairs

if (mongoose.models.AssetRepair) mongoose.deleteModel('AssetRepair');
export const AssetRepair: Model<AssetRepairDoc> = mongoose.model<AssetRepairDoc>('AssetRepair', schema);
