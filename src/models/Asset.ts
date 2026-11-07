import mongoose, { Model, Schema, Types } from 'mongoose';
import { ASSET_CATEGORIES, ASSET_CONDITIONS, ASSET_STATUSES, type AssetCategory, type AssetCondition, type AssetStatus } from '@/lib/logistics/schemas';
import type { LoadSpec } from '@/lib/logistics/sizes';

/**
 * One physical piece of stand equipment (a roll-up, a kiosk, a tablet...), followed on its own from depot to stand and
 * back. `code` is printed on its QR label; its history lives in AssetEvent (the "passport").
 */
export interface AssetDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  code: string;
  name: string;
  category: AssetCategory;
  condition: AssetCondition;
  status: AssetStatus;
  /** The depot or site for `depot` / `site`; the destination, if known, for `transit`; empty otherwise. */
  placeId?: Types.ObjectId | null;
  valueCents?: number | null;
  note: string;
  /** Its own size for loading (lot 3); empty: its category's (sizes.ts). */
  load?: LoadSpec | null;
  /** An open repair file (AssetRepair): it cannot be picked for an order. */
  inRepair?: boolean;
  /** Retired from the fleet (sold, scrapped, given away): kept for its history, never moved again. */
  retiredAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<AssetDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    code: { type: String, required: true, uppercase: true, minlength: 6, maxlength: 6 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    category: { type: String, enum: ASSET_CATEGORIES, required: true },
    condition: { type: String, enum: ASSET_CONDITIONS, default: 'good' },
    status: { type: String, enum: ASSET_STATUSES, required: true },
    placeId: { type: Schema.Types.ObjectId, ref: 'LogisticsPlace', default: null },
    valueCents: { type: Number, min: 0, default: null },
    note: { type: String, trim: true, maxlength: 280, default: '' },
    load: { type: { _id: false, l: Number, w: Number, h: Number, upright: Boolean, top: Boolean }, default: null },
    inRepair: { type: Boolean, default: false },
    retiredAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ code: 1 }, { unique: true }); // label lookups; codes are global so a label never means two pieces
schema.index({ companyId: 1, status: 1, updatedAt: -1 }); // a brand's equipment by status
schema.index({ companyId: 1, placeId: 1 }); // what is in a place

if (mongoose.models.Asset) mongoose.deleteModel('Asset');
export const Asset: Model<AssetDoc> = mongoose.model<AssetDoc>('Asset', schema);
