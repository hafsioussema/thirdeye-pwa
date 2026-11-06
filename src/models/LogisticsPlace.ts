import mongoose, { Model, Schema, Types } from 'mongoose';
import { PLACE_KINDS, type PlaceKind } from '@/lib/logistics/schemas';

/**
 * Where a brand's equipment can be (module 5, logistics): a depot it is stored in, or a site it is sent to (a stand in a
 * store). Independent of the other modules for now; `refs` will point at a booking (spaces module), a catalog store and
 * stand (Project Manager module) or a campaign once they are connected.
 */
export interface LogisticsPlaceDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  kind: PlaceKind;
  name: string;
  address: string;
  city: string;
  /** The pin chosen on the map (or found from the address), shown on the places map. */
  location?: { lat: number; lng: number } | null;
  refs?: { bookingId?: Types.ObjectId; storeId?: Types.ObjectId; standId?: Types.ObjectId; campaignId?: Types.ObjectId };
  /** The QR of the site's count page (lot 5): a new link (version + 1) stops the one printed before. */
  countLinkVersion?: number;
  /** Hidden from pickers; only possible once nothing is stored there. */
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<LogisticsPlaceDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: PLACE_KINDS, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    address: { type: String, trim: true, maxlength: 160, default: '' },
    city: { type: String, trim: true, maxlength: 60, default: '' },
    location: { type: { _id: false, lat: { type: Number, min: -90, max: 90 }, lng: { type: Number, min: -180, max: 180 } }, default: null },
    refs: {
      type: { _id: false, bookingId: Schema.Types.ObjectId, storeId: Schema.Types.ObjectId, standId: Schema.Types.ObjectId, campaignId: Schema.Types.ObjectId },
      default: undefined,
    },
    countLinkVersion: { type: Number, default: 0 },
    archivedAt: { type: Date },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, kind: 1, name: 1 }); // a brand's depots and sites

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (same as TeamAssignment).
if (mongoose.models.LogisticsPlace) mongoose.deleteModel('LogisticsPlace');
export const LogisticsPlace: Model<LogisticsPlaceDoc> = mongoose.model<LogisticsPlaceDoc>('LogisticsPlace', schema);
