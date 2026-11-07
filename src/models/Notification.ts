import mongoose, { Model, Schema, Types } from 'mongoose';

export const NotificationType = {
  NEW_APPLICATION: 'NEW_APPLICATION',
  OFFER_ACCEPTED: 'OFFER_ACCEPTED',
  OFFER_REJECTED: 'OFFER_REJECTED',
  /** To a promoter, the day before (or the morning of) a team assignment. */
  MISSION_REMINDER: 'MISSION_REMINDER',
  /** To a promoter, once a project manager evaluated one of their assignments. */
  EVALUATION_RECEIVED: 'EVALUATION_RECEIVED',
  /** Budget threshold alert (80%, 90%, 100%). */
  BUDGET_ALERT: 'BUDGET_ALERT',
  /** To a project manager applicant, when HR schedules (or moves) an online interview. */
  INTERVIEW_SCHEDULED: 'INTERVIEW_SCHEDULED',
  /** To a project manager applicant, when HR cancels their interview. */
  INTERVIEW_CANCELLED: 'INTERVIEW_CANCELLED',
  /** To an agent, when a project manager invites them to a recorded interview with AI questions. */
  AI_INTERVIEW_INVITED: 'AI_INTERVIEW_INVITED',
  /** To the project manager, once the agent's recorded interview is analysed. */
  AI_INTERVIEW_COMPLETED: 'AI_INTERVIEW_COMPLETED',
  /** To a project manager, when a promoter of their team has not checked in after the start of the shift. */
  CHECK_IN_MISSING: 'CHECK_IN_MISSING',
  /** To a project manager, when a promoter of their team reports they cannot come on a day. */
  ABSENCE_REPORTED: 'ABSENCE_REPORTED',
  /** To a project manager, when a promoter checks in far from their stand. */
  CHECK_IN_OFF_SITE: 'CHECK_IN_OFF_SITE',
  /** To a project manager, when a promoter's end-of-day report says the stock is low or out. */
  STOCK_ALERT: 'STOCK_ALERT',
  /** To a promoter: a brief from their project manager. To a project manager: a promoter's reply to one. */
  TEAM_BRIEF: 'TEAM_BRIEF',
  /** To a promoter, when their project manager adds, changes, cancels, ends or hands over one of their missions. */
  MISSION_UPDATE: 'MISSION_UPDATE',
  /** To a promoter, when their project manager's store check found issues on their stand. */
  INSPECTION_FEEDBACK: 'INSPECTION_FEEDBACK',
  /** To a promoter, when their project manager approves or corrects their hours. */
  HOURS_UPDATE: 'HOURS_UPDATE',
  /** A day swap between two promoters: asked to the colleague, accepted (to the PM), decided (to both). */
  SWAP_REQUEST: 'SWAP_REQUEST',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export interface NotificationDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  /**
   * The record the notification is about: the application, or the team assignment (reminder) or evaluation it reports.
   * With `type`, it keeps one notification per event (unique index below). Optional for system/budget alerts.
   */
  applicationId?: Types.ObjectId | null;
  offerId?: Types.ObjectId | null;
  allocationId?: Types.ObjectId | null;
  /** Where a click goes, for notifications that are not about an offer (e.g. /app/missions). */
  link?: string;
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
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', default: null },
    offerId: { type: Schema.Types.ObjectId, ref: 'JobOffer', default: null },
    allocationId: { type: Schema.Types.ObjectId, ref: 'BudgetAllocation', default: null },
    link: { type: String, trim: true, maxlength: 200 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    type: { type: String, enum: Object.values(NotificationType), required: true },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index(
  { userId: 1, applicationId: 1, type: 1 },
  { unique: true, partialFilterExpression: { applicationId: { $type: 'objectId' } } },
);
schema.index({ userId: 1, read: 1, createdAt: -1 });

// Re-register on every evaluation (like TeamAssignment): `next dev` would otherwise keep an old schema, here the old list
// of types, and reject the new ones. Production evaluates this module once.
if (mongoose.models.Notification) mongoose.deleteModel('Notification');
export const Notification: Model<NotificationDoc> = mongoose.model<NotificationDoc>('Notification', schema);
