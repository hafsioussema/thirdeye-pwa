import mongoose, { Model, Schema, Types } from 'mongoose';

export const InterviewStatus = {
  SCHEDULED: 'SCHEDULED',
  DONE: 'DONE',
  CANCELLED: 'CANCELLED',
} as const;
export type InterviewStatus = (typeof InterviewStatus)[keyof typeof InterviewStatus];

/**
 * GOOGLE_MEET: Google Calendar event with a Meet link, the candidate gets Google's e-mail invitation (needs the GOOGLE_*
 * settings). JITSI: room made by the app (meet.jit.si, no account), when Google is not set up. CUSTOM: a link HR pasted.
 */
export const MeetProvider = { GOOGLE_MEET: 'GOOGLE_MEET', JITSI: 'JITSI', CUSTOM: 'CUSTOM' } as const;
export type MeetProvider = (typeof MeetProvider)[keyof typeof MeetProvider];

/** An online interview between an HR manager and a project manager applicant, before HR hires them. */
export interface InterviewDoc {
  _id: Types.ObjectId;
  candidateId: Types.ObjectId;
  hrId: Types.ObjectId;
  scheduledAt: Date;
  /** 15 to 180 minutes. */
  durationMinutes: number;
  meetUrl: string;
  provider: MeetProvider;
  /** The Google Calendar event behind a GOOGLE_MEET link, to move or cancel it there too. */
  googleEventId?: string;
  /** Shown to the candidate (what to prepare, who joins). */
  note?: string;
  status: InterviewStatus;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<InterviewDoc>(
  {
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    hrId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, required: true, min: 15, max: 180 },
    meetUrl: { type: String, required: true, trim: true, maxlength: 300 },
    provider: { type: String, enum: Object.values(MeetProvider), required: true },
    googleEventId: { type: String },
    note: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: Object.values(InterviewStatus), default: InterviewStatus.SCHEDULED },
  },
  { timestamps: true },
);

schema.index({ candidateId: 1, scheduledAt: -1 }); // a candidate's interviews
schema.index({ hrId: 1, scheduledAt: 1 }); // an HR manager's agenda

// Re-register on every evaluation (like Notification): `next dev` would otherwise keep an old schema.
if (mongoose.models.Interview) mongoose.deleteModel('Interview');
export const Interview: Model<InterviewDoc> = mongoose.model<InterviewDoc>('Interview', schema);
