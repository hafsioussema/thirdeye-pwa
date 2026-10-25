import mongoose, { Model, Schema, Types } from 'mongoose';

export interface SpaceDayLockDoc {
  _id: Types.ObjectId;
  spaceId: Types.ObjectId;
  day: string; // 'YYYY-MM-DD' UTC
  bookingId: Types.ObjectId;
  createdAt: Date;
}

const schema = new Schema<SpaceDayLockDoc>(
  {
    spaceId: { type: Schema.Types.ObjectId, ref: 'PromotionSpace', required: true, index: true },
    day: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Compound unique index ensuring no two bookings can lock the same space on the same day
schema.index({ spaceId: 1, day: 1 }, { unique: true });

if (mongoose.models.SpaceDayLock) mongoose.deleteModel('SpaceDayLock');
export const SpaceDayLock: Model<SpaceDayLockDoc> = mongoose.model<SpaceDayLockDoc>(
  'SpaceDayLock',
  schema,
);

/**
 * Returns an array of 'YYYY-MM-DD' dates between startsAt and endsAt inclusive (UTC).
 */
export function getDaysListUtc(startsAt: Date, endsAt: Date): string[] {
  const days: string[] = [];
  const curr = new Date(Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth(), startsAt.getUTCDate()));
  const end = new Date(Date.UTC(endsAt.getUTCFullYear(), endsAt.getUTCMonth(), endsAt.getUTCDate()));

  while (curr <= end) {
    const y = curr.getUTCFullYear();
    const m = String(curr.getUTCMonth() + 1).padStart(2, '0');
    const d = String(curr.getUTCDate()).padStart(2, '0');
    days.push(`${y}-${m}-${d}`);
    curr.setUTCDate(curr.getUTCDate() + 1);
  }
  return days;
}
