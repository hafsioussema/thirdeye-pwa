import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A picture used by survey questions. Immutable: published surveys keep pointing at the same bytes, so an image is never
 * edited or replaced (a new picture is a new row with a new key). The random `key` (128 bits) is what questions reference
 * and what the public page loads, so it cannot be guessed; bytes live in MongoDB like the logistics photos.
 */
export interface EngagementImageDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  key: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  size: number;
  bytes: Buffer;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const schema = new Schema<EngagementImageDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true },
    contentType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    size: { type: Number, required: true },
    bytes: { type: Buffer, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

schema.index({ key: 1 }, { unique: true });
schema.index({ companyId: 1, createdAt: -1 });

if (mongoose.models.EngagementImage) mongoose.deleteModel('EngagementImage');
export const EngagementImage: Model<EngagementImageDoc> = mongoose.model<EngagementImageDoc>('EngagementImage', schema);
