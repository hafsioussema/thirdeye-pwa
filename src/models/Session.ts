import mongoose, { Model, Schema, Types } from 'mongoose';

// One document per logged-in device. Holds the *hash* of the current refresh token.
export interface SessionDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string; // sha256 of the current refresh token
  prevTokenHash?: string; // previous refresh token: presenting it again = theft signal
  expiresAt: Date; // sliding idle expiry (Mongo's TTL index also deletes the document after this)
  absoluteExpiresAt: Date; // hard cap, never extended
  ip?: string;
  userAgent?: string;
  lastUsedAt: Date;
  createdAt: Date;
}

const schema = new Schema<SessionDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    prevTokenHash: { type: String, index: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    absoluteExpiresAt: { type: Date, required: true },
    ip: String,
    userAgent: { type: String, maxlength: 512 },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const Session: Model<SessionDoc> = (mongoose.models.Session as Model<SessionDoc>) ?? mongoose.model<SessionDoc>('Session', schema);
