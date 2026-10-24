import mongoose, { Model, Schema, Types } from 'mongoose';
import { SPACE_STATUSES, type SpaceStatus } from '@/lib/campaigns/types';

/**
 * TEMPORARY: bookings of the sample marketplace (src/lib/campaigns/sample-marketplace.ts), so Campaigns can be built and
 * shown before étudiant 1's Booking ships. Delete this model with the sample marketplace when the real one is bound.
 */
export interface SampleBookingDoc {
  _id: Types.ObjectId;
  standId: string;
  campaignId: Types.ObjectId;
  companyId: Types.ObjectId;
  from: Date;
  to: Date;
  status: SpaceStatus;
  agreedPrice?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<SampleBookingDoc>(
  {
    standId: { type: String, required: true },
    campaignId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    status: { type: String, enum: SPACE_STATUSES, required: true },
    agreedPrice: { type: Number, default: null },
  },
  { timestamps: true },
);

schema.index({ standId: 1, status: 1, from: 1 }); // availability checks

if (mongoose.models.SampleBooking) mongoose.deleteModel('SampleBooking');
export const SampleBooking: Model<SampleBookingDoc> = mongoose.model<SampleBookingDoc>('SampleBooking', schema);
