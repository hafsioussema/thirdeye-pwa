import { validProposedDates } from '@/lib/spaces/booking-dates';
import mongoose, { Model, Schema, Types } from 'mongoose';
import { ALLOWED_ACTIVITIES, AllowedActivity } from './PromotionSpace';
import { BOOKING_STATUSES, type BookingStatus } from '@/lib/spaces/constants';

export { BOOKING_STATUSES, type BookingStatus };

export interface NegotiationMessage {
  senderId: Types.ObjectId;
  role: 'HYPERMARKET' | 'COMPANY';
  message: string;
  proposedDailyRate?: number;
  proposedDates?: {
    startsAt: Date;
    endsAt: Date;
  };
  createdAt: Date;
}

export interface StandCustomizationData {
  brandName?: string;
  primaryColor?: string;
  layout?: 'SAMPLING' | 'RECEPTION' | 'SHOWCASE';
  accessories?: {
    ledGlow?: boolean;
    brochureRack?: boolean;
    rollupBanner?: boolean;
  };
}

export interface BookingNotification { eventId: string; recipientId: Types.ObjectId; kind: 'created'|'ACCEPT'|'REFUSE'|'COUNTER'|'CANCEL'; createdAt: Date; readAt?: Date | null }
export interface BookingDoc {
  notifications?: BookingNotification[];
  _id: Types.ObjectId;
  spaceId: Types.ObjectId;
  storeId: Types.ObjectId;
  companyId: Types.ObjectId; // User with role COMPANY
  campaignId?: Types.ObjectId | null; // Student 2's future Campaign
  startsAt: Date; // UTC midnight
  endsAt: Date; // UTC midnight
  proposedDailyRate: number;
  totalPrice: number;
  activityType: AllowedActivity;
  status: BookingStatus;
  notes?: string;
  customization?: StandCustomizationData | null;
  negotiation: NegotiationMessage[];
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const negotiationSchema = new Schema<NegotiationMessage>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['HYPERMARKET', 'COMPANY'], required: true },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    proposedDailyRate: { type: Number, min: 1 },
    proposedDates: {
      startsAt: { type: Date },
      endsAt: { type: Date },
    },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const schema = new Schema<BookingDoc>(
  {
    spaceId: { type: Schema.Types.ObjectId, ref: 'PromotionSpace', required: true, index: true },
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: undefined },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    proposedDailyRate: { type: Number, required: true, min: 1 },
    totalPrice: { type: Number, required: true, min: 1 },
    activityType: { type: String, enum: ALLOWED_ACTIVITIES, required: true },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'PENDING',
      index: true,
    },
    notes: { type: String, trim: true, maxlength: 500 },
    customization: { type: Schema.Types.Mixed, default: undefined },
    negotiation: { type: [negotiationSchema], default: [] },
    notifications: { type: [new Schema({eventId:{type:String,required:true},recipientId:{type:Schema.Types.ObjectId,required:true},kind:{type:String,enum:['created','ACCEPT','REFUSE','COUNTER','CANCEL'],required:true},createdAt:{type:Date,required:true},readAt:{type:Date,default:null}},{_id:false})], default: [] },
    cancellationReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true },
);

schema.index({ spaceId: 1, startsAt: 1, endsAt: 1, status: 1 });
schema.index({ storeId: 1, status: 1 });
schema.index({ companyId: 1, startsAt: -1 });
// One active request per company, space and period: a double submit cannot create two (atomic, no extra field).
schema.index({ companyId: 1, spaceId: 1, startsAt: 1, endsAt: 1 }, { unique: true, name: 'one_active_request', partialFilterExpression: { status: { $in: ['PENDING', 'COUNTER_OFFER'] } } });
// Notification inbox lookup is always recipient-scoped.
schema.index({ 'notifications.recipientId': 1 });

if (mongoose.models.Booking) mongoose.deleteModel('Booking');
export const Booking: Model<BookingDoc> = mongoose.model<BookingDoc>('Booking', schema);

export function toPublicBooking(doc: BookingDoc) {
  return {
    id: String(doc._id),
    spaceId: String(doc.spaceId),
    storeId: String(doc.storeId),
    companyId: String(doc.companyId),
    campaignId: doc.campaignId ? String(doc.campaignId) : null,
    startsAt: doc.startsAt,
    endsAt: doc.endsAt,
    proposedDailyRate: doc.proposedDailyRate,
    totalPrice: doc.totalPrice,
    activityType: doc.activityType,
    status: doc.status,
    notes: doc.notes ?? null,
    customization: (doc.customization as StandCustomizationData | null | undefined) ?? null,
    negotiation: (doc.negotiation ?? []).map((n) => {
      const dates = validProposedDates(n.proposedDates);
      return {
        senderId: String(n.senderId),
        role: n.role,
        message: n.message,
        proposedDailyRate: n.proposedDailyRate ?? null,
        proposedDates: dates ? { startsAt: dates.startsAt, endsAt: dates.endsAt } : null,
        createdAt: n.createdAt,
      };
    }),
    cancellationReason: doc.cancellationReason ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
