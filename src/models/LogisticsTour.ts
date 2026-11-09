import mongoose, { Model, Schema, Types } from 'mongoose';
import { ORDER_KINDS, TOUR_STATUSES, type OrderKind, type TourStatus } from '@/lib/logistics/delivery-schemas';

/**
 * A delivery run (lot 2): one vehicle and driver, one day, its stops in driving order. The driver opens it from a link
 * without an account (tokens.ts); while the run is on, the phone sends its position.
 */
export interface LogisticsTourDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  /** Empty on runs made before lot 6: a delivery. A return run picks pieces up at its stops and brings them to the depot. */
  kind?: OrderKind;
  date: Date;
  depotId: Types.ObjectId;
  vehicle: string;
  /** The van's load space in cm (lot 3); `model`: a catalogue id (vehicles.ts) or the model as typed. */
  cargo?: { model: string | null; l: number; w: number; h: number } | null;
  driverName: string;
  driverPhone: string;
  stops: { orderId: Types.ObjectId; seq: number; arrivedAt?: Date | null }[];
  status: TourStatus;
  /** Bumped when a new driver link is made: the previous link stops working. */
  linkVersion: number;
  position?: { lat: number; lng: number; accuracy?: number | null; heading?: number | null; speed?: number | null; at: Date } | null;
  distanceKm: number;
  costCents?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<LogisticsTourDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ORDER_KINDS, default: 'delivery' },
    date: { type: Date, required: true },
    depotId: { type: Schema.Types.ObjectId, ref: 'LogisticsPlace', required: true },
    vehicle: { type: String, trim: true, maxlength: 60, required: true },
    cargo: { type: { _id: false, model: String, l: Number, w: Number, h: Number }, default: null },
    driverName: { type: String, trim: true, maxlength: 80, required: true },
    driverPhone: { type: String, trim: true, maxlength: 30, default: '' },
    stops: [{ _id: false, orderId: { type: Schema.Types.ObjectId, ref: 'LogisticsOrder', required: true }, seq: Number, arrivedAt: { type: Date, default: null } }],
    status: { type: String, enum: TOUR_STATUSES, default: 'planned' },
    linkVersion: { type: Number, default: 0 },
    position: { type: { _id: false, lat: Number, lng: Number, accuracy: Number, heading: Number, speed: Number, at: Date }, default: null },
    distanceKm: { type: Number, default: 0 },
    costCents: { type: Number, min: 0, default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, date: -1 });

if (mongoose.models.LogisticsTour) mongoose.deleteModel('LogisticsTour');
export const LogisticsTour: Model<LogisticsTourDoc> = mongoose.model<LogisticsTourDoc>('LogisticsTour', schema);
