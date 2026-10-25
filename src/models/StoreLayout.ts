import mongoose, { Schema, type Model, type Types } from 'mongoose';
import type { StoreLayout } from '@/lib/layouts/schema';
export interface StoreLayoutDoc {
  storeId: Types.ObjectId;
  revision: number;
  draft: StoreLayout;
  published: StoreLayout | null;
}
const schema = new Schema<StoreLayoutDoc>({
  storeId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: 'Store' },
  revision: { type: Number, required: true },
  draft: { type: Schema.Types.Mixed, required: true },
  published: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true });
export const StoreLayoutModel = (mongoose.models.StoreLayout as Model<StoreLayoutDoc>) || mongoose.model<StoreLayoutDoc>('StoreLayout', schema);
