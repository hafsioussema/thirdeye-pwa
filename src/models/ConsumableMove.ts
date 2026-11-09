import mongoose, { Model, Schema, Types } from 'mongoose';
import { SUPPLY_MOVE_TYPES, type SupplyMoveType } from '@/lib/logistics/supply-schemas';

/**
 * One line of a consumable's stock in a place, never edited (lot 5): stocked in a depot, sent with an order, received,
 * or counted. The stock is the sum of `delta`. A count keeps what was seen (`counted`); its delta is what that changed.
 * `batchId` is unique: a count or a reception sent twice (offline, flaky network) is saved once.
 */
export interface ConsumableMoveDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  consumableId: Types.ObjectId;
  placeId: Types.ObjectId;
  type: SupplyMoveType;
  delta: number;
  counted?: number | null;
  orderId?: Types.ObjectId | null;
  batchId: string;
  /** Who: the brand user's name, or the name typed on a link page. */
  by: string;
  note: string;
  at: Date;
}

const schema = new Schema<ConsumableMoveDoc>({
  companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  consumableId: { type: Schema.Types.ObjectId, ref: 'Consumable', required: true },
  placeId: { type: Schema.Types.ObjectId, ref: 'LogisticsPlace', required: true },
  type: { type: String, enum: SUPPLY_MOVE_TYPES, required: true },
  delta: { type: Number, required: true },
  counted: { type: Number, min: 0, default: null },
  orderId: { type: Schema.Types.ObjectId, ref: 'LogisticsOrder', default: null },
  batchId: { type: String, required: true },
  by: { type: String, trim: true, maxlength: 80, default: '' },
  note: { type: String, trim: true, maxlength: 280, default: '' },
  at: { type: Date, required: true, default: () => new Date() },
});

schema.index({ batchId: 1 }, { unique: true });
schema.index({ companyId: 1, consumableId: 1, placeId: 1, at: 1 }); // a stock and its counts

if (mongoose.models.ConsumableMove) mongoose.deleteModel('ConsumableMove');
export const ConsumableMove: Model<ConsumableMoveDoc> = mongoose.model<ConsumableMoveDoc>('ConsumableMove', schema);
