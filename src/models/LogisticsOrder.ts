import mongoose, { Model, Schema, Types } from 'mongoose';
import { INCIDENT_TYPES, ORDER_KINDS, ORDER_STATUSES, type IncidentType, type OrderKind, type OrderStatus } from '@/lib/logistics/delivery-schemas';
import { ASSET_CATEGORIES, type AssetCategory } from '@/lib/logistics/schemas';

type Gps = { lat: number; lng: number; accuracy?: number | null };

/**
 * An equipment order (lot 2): what a site needs for a period, by category and quantity. The real pieces are chosen by
 * scanning them in the depot (`picked`), travel with a tour, and are checked on arrival (`reception`, lot 4). Anything
 * that did not arrive as expected becomes an incident. Consumables (lot 5) travel with it by quantity (`supplies`). A return (lot 6) is an order going back: `kind: 'return'`, from
 * `siteId` to `depotId`, its pieces known from the start, checked at the depot.
 */
export interface LogisticsOrderDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  /** Empty on orders made before lot 6: a delivery. */
  kind?: OrderKind;
  returnOf?: Types.ObjectId | null;
  /** The brand's campaign it serves (module 2), if chosen: its transport, repairs and losses go to that campaign's budget. */
  campaignId?: Types.ObjectId | null;
  number: string;
  siteId: Types.ObjectId;
  depotId: Types.ObjectId;
  from: Date;
  to: Date;
  note: string;
  lines: { category: AssetCategory; quantity: number }[];
  /** Consumables (lot 5): how many are asked for, set aside in the depot, then counted on arrival (null until then). */
  supplies?: { consumableId: Types.ObjectId; quantity: number; prepared: number; received?: number | null }[];
  picked: Types.ObjectId[];
  /** Scan sessions already applied: a session sent twice (offline, flaky network) changes nothing. */
  pickBatches: string[];
  status: OrderStatus;
  tourId?: Types.ObjectId | null;
  reception?: {
    batchId: string;
    at: Date;
    by: string;
    checked: string[];
    missing: string[];
    extra: string[];
    damaged: string[];
    photoIds: Types.ObjectId[];
    gps?: Gps | null;
    note: string;
  } | null;
  /** A consumable's incident has no code: its product and how many are missing or extra. */
  incidents: { type: IncidentType; code: string; name: string; note: string; photoId?: Types.ObjectId | null; at: Date; consumableId?: Types.ObjectId | null; quantity?: number | null }[];
  /** Its share of the transport cost, in TND cents (for the campaign budget, module 2). */
  costCents?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const gps = { type: { _id: false, lat: Number, lng: Number, accuracy: Number }, default: null };

const schema = new Schema<LogisticsOrderDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ORDER_KINDS, default: 'delivery' },
    returnOf: { type: Schema.Types.ObjectId, ref: 'LogisticsOrder', default: null },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
    number: { type: String, required: true, uppercase: true, minlength: 6, maxlength: 6 },
    siteId: { type: Schema.Types.ObjectId, ref: 'LogisticsPlace', required: true },
    depotId: { type: Schema.Types.ObjectId, ref: 'LogisticsPlace', required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 280, default: '' },
    lines: [{ _id: false, category: { type: String, enum: ASSET_CATEGORIES, required: true }, quantity: { type: Number, min: 1, max: 200, required: true } }],
    supplies: [{
      _id: false,
      consumableId: { type: Schema.Types.ObjectId, ref: 'Consumable', required: true },
      quantity: { type: Number, min: 1, required: true },
      prepared: { type: Number, min: 0, default: 0 },
      received: { type: Number, min: 0, default: null },
    }],
    picked: [{ type: Schema.Types.ObjectId, ref: 'Asset' }],
    pickBatches: [{ type: String }],
    status: { type: String, enum: ORDER_STATUSES, default: 'draft' },
    tourId: { type: Schema.Types.ObjectId, ref: 'LogisticsTour', default: null },
    reception: {
      type: {
        _id: false,
        batchId: String,
        at: Date,
        by: { type: String, default: '' },
        checked: [String],
        missing: [String],
        extra: [String],
        damaged: [String],
        photoIds: [{ type: Schema.Types.ObjectId, ref: 'LogisticsPhoto' }],
        gps,
        note: { type: String, default: '' },
      },
      default: null,
    },
    incidents: [{
      _id: false,
      type: { type: String, enum: INCIDENT_TYPES, required: true },
      code: { type: String, default: '' },
      name: { type: String, default: '' },
      note: { type: String, maxlength: 280, default: '' },
      photoId: { type: Schema.Types.ObjectId, ref: 'LogisticsPhoto', default: null },
      at: { type: Date, default: () => new Date() },
      consumableId: { type: Schema.Types.ObjectId, ref: 'Consumable', default: null },
      quantity: { type: Number, default: null },
    }],
    costCents: { type: Number, min: 0, default: null },
  },
  { timestamps: true },
);

schema.index({ number: 1 }, { unique: true }); // printed on the delivery note
schema.index({ companyId: 1, status: 1, from: 1 }); // a brand's orders by status
schema.index({ companyId: 1, picked: 1 }); // which order holds a piece
schema.index({ companyId: 1, campaignId: 1 }, { partialFilterExpression: { campaignId: { $type: 'objectId' } } }); // a campaign's costs

if (mongoose.models.LogisticsOrder) mongoose.deleteModel('LogisticsOrder');
export const LogisticsOrder: Model<LogisticsOrderDoc> = mongoose.model<LogisticsOrderDoc>('LogisticsOrder', schema);
