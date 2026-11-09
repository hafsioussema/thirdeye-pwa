import mongoose, { Model, Schema, Types } from 'mongoose';
import { SUPPLY_KINDS, type SupplyKind } from '@/lib/logistics/supply-schemas';

/**
 * A consumable (lot 5): a product, a sample, a flyer or a goodie, counted by quantity, not piece by piece. Its stock in
 * each place is the sum of its moves (ConsumableMove). `ean` is the barcode printed on it, scanned to count it.
 */
export interface ConsumableDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  kind: SupplyKind;
  ean?: string | null;
  unitCostCents?: number | null;
  /** Below this on a site: an alert. */
  minStock?: number | null;
  retiredAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<ConsumableDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    kind: { type: String, enum: SUPPLY_KINDS, required: true },
    ean: { type: String, default: null },
    unitCostCents: { type: Number, min: 0, default: null },
    minStock: { type: Number, min: 0, default: null },
    retiredAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, ean: 1 }, { unique: true, partialFilterExpression: { ean: { $type: 'string' } } }); // one product per barcode
schema.index({ companyId: 1, name: 1 });

if (mongoose.models.Consumable) mongoose.deleteModel('Consumable');
export const Consumable: Model<ConsumableDoc> = mongoose.model<ConsumableDoc>('Consumable', schema);
