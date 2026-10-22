import mongoose, { Model, Schema, Types } from 'mongoose';

export const NotificationType = {
  NEW_APPLICATION: 'NEW_APPLICATION',
  OFFER_ACCEPTED: 'OFFER_ACCEPTED',
  OFFER_REJECTED: 'OFFER_REJECTED',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export interface NotificationDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  applicationId: Types.ObjectId;
  offerId?: Types.ObjectId;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<NotificationDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true },
    offerId: { type: Schema.Types.ObjectId, ref: 'JobOffer' },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    type: { type: String, enum: Object.values(NotificationType), required: true },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ userId: 1, applicationId: 1, type: 1 }, { unique: true });
schema.index({ userId: 1, read: 1, createdAt: -1 });

export const Notification: Model<NotificationDoc> =
  (mongoose.models.Notification as Model<NotificationDoc>) ?? mongoose.model<NotificationDoc>('Notification', schema);
