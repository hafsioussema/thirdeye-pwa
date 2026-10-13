import mongoose, { Model, Schema } from 'mongoose';

// Fixed-window counters shared by every app instance. Documents expire on their own (TTL index).
export interface RateLimitDoc {
  key: string;
  count: number;
  expiresAt: Date;
}

const schema = new Schema<RateLimitDoc>({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

export const RateLimit: Model<RateLimitDoc> =
  (mongoose.models.RateLimit as Model<RateLimitDoc>) ?? mongoose.model<RateLimitDoc>('RateLimit', schema);
