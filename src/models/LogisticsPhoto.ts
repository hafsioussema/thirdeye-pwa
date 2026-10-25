import mongoose, { Model, Schema, Types } from 'mongoose';
import { PHOTO_KINDS, type PhotoKind } from '@/lib/logistics/delivery-schemas';

/**
 * A photo taken at a reception (the stand set up, the paper delivery note, a damaged piece). Kept in the database and
 * shown only to the brand: shrunk on the phone first, so it stays small.
 */
export interface LogisticsPhotoDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  orderId: Types.ObjectId;
  kind: PhotoKind;
  contentType: string;
  data: Buffer;
  createdAt: Date;
}

const schema = new Schema<LogisticsPhotoDoc>({
  companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  orderId: { type: Schema.Types.ObjectId, ref: 'LogisticsOrder', required: true },
  kind: { type: String, enum: PHOTO_KINDS, required: true },
  contentType: { type: String, required: true },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: () => new Date() },
});

schema.index({ companyId: 1, orderId: 1 });

if (mongoose.models.LogisticsPhoto) mongoose.deleteModel('LogisticsPhoto');
export const LogisticsPhoto: Model<LogisticsPhotoDoc> = mongoose.model<LogisticsPhotoDoc>('LogisticsPhoto', schema);
