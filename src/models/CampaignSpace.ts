import mongoose, { Model, Schema, Types } from 'mongoose';
import { SPACE_STATUSES, type SpaceStatus } from '@/lib/campaigns/types';

/**
 * A stand booked for one of a brand's campaigns: the link between a Campaign and the marketplace's Booking (étudiant 1).
 * The marketplace owns the booking; this keeps what Campaigns shows and acts on: a snapshot of the stand, the status
 * (updated through BookingEvents) and, once accepted and confirmed, the "espaces" expense it created.
 */
export interface CampaignSpaceDoc {
  _id: Types.ObjectId;
  campaignId: Types.ObjectId;
  companyId: Types.ObjectId;
  /** The marketplace's booking id (opaque string, not ours). */
  bookingId: string;
  stand: { id: string; name: string; storeName: string; city: string; hypermarketId: string };
  from: Date;
  to: Date;
  status: SpaceStatus;
  /** Our estimate when requested (TND); null when the stand had no price for the period. */
  estimatedPrice: number | null;
  /** Set by the marketplace at acceptance, after any counter-offer. */
  agreedPrice?: number | null;
  /** Set when the brand confirms the accepted price. Null until confirmed. */
  confirmedAt?: Date | null;
  /** The expense created at acceptance. */
  expenseId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<CampaignSpaceDoc>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    bookingId: { type: String, required: true },
    stand: {
      id: { type: String, required: true },
      name: { type: String, required: true },
      storeName: { type: String, required: true },
      city: { type: String, required: true },
      hypermarketId: { type: String, required: true },
    },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    status: { type: String, enum: SPACE_STATUSES, required: true },
    estimatedPrice: { type: Number, default: null, min: 0 },
    agreedPrice: { type: Number, default: null, min: 0 },
    confirmedAt: { type: Date, default: null },
    expenseId: { type: Schema.Types.ObjectId, ref: 'CampaignExpense', default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, campaignId: 1, createdAt: -1 }); // a campaign's spaces
schema.index({ bookingId: 1 }, { unique: true }); // BookingEvents find the space by booking

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignSpace) mongoose.deleteModel('CampaignSpace');
export const CampaignSpace: Model<CampaignSpaceDoc> = mongoose.model<CampaignSpaceDoc>('CampaignSpace', schema);
