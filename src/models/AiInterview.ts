import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * INVITED: sent to the agent. IN_PROGRESS: consent given, answering. ANALYZED: every answer sent and analysed.
 * EXPIRED: the deadline passed before the end (set when read, no scheduled job).
 */
export const AiInterviewStatus = {
  INVITED: 'INVITED',
  IN_PROGRESS: 'IN_PROGRESS',
  ANALYZED: 'ANALYZED',
  EXPIRED: 'EXPIRED',
} as const;
export type AiInterviewStatus = (typeof AiInterviewStatus)[keyof typeof AiInterviewStatus];

/**
 * Where a transcript comes from: Groq Whisper on the server, the browser's speech recognition, or nothing heard (NONE).
 * FAILED: there is a recording but it could not be transcribed (network, quota): it says nothing about the answer.
 */
export const TranscriptSource = { WHISPER: 'WHISPER', BROWSER: 'BROWSER', NONE: 'NONE', FAILED: 'FAILED' } as const;
export type TranscriptSource = (typeof TranscriptSource)[keyof typeof TranscriptSource];

export interface AiQuestion {
  text: string;
  /** Seconds to think before answering. */
  prepSeconds: number;
  /** Seconds of recording at most. */
  answerSeconds: number;
}

export interface AiAnswer {
  index: number;
  /** When the agent first saw the question: the server checks the time limits from here. */
  openedAt: Date;
  answeredAt?: Date;
  /** The recorded answer in GridFS: a video (camera and microphone), or audio only when there is no camera. */
  mediaFileId?: Types.ObjectId;
  mimeType?: string;
  durationSeconds?: number;
  transcript?: string;
  transcriptSource?: TranscriptSource;
}

/** 1 to 5 per criterion. The AI scores what was said, never the face, the voice or the accent. */
export interface AiCriteria {
  relevance: number;
  skills: number;
  examples: number;
  clarity: number;
  motivation: number;
}

export interface AiAnalysis {
  criteria: AiCriteria;
  /** No score for an answer that could not be transcribed. */
  perQuestion: { index: number; score?: number; comment: string }[];
  /** 0 to 100. */
  overall: number;
  summary: string;
  strengths: string[];
  concerns: string[];
  /** Questions the project manager can ask in the human interview. */
  followUps: string[];
  /** AI: written by the model. RULES: the model was unavailable, scores from answer length only. */
  source: 'AI' | 'RULES';
  /** Some recordings could not be transcribed: the scores mean nothing until the analysis is run again. */
  incomplete?: boolean;
  model?: string;
  analyzedAt: Date;
}

/** A recorded interview with AI questions, before the human interview: one per application. */
export interface AiInterviewDoc {
  _id: Types.ObjectId;
  applicationId: Types.ObjectId;
  offerId: Types.ObjectId;
  candidateId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  questions: AiQuestion[];
  answers: AiAnswer[];
  analysis?: AiAnalysis;
  status: AiInterviewStatus;
  consentAt?: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const score = { type: Number, min: 1, max: 5, required: true };

const schema = new Schema<AiInterviewDoc>(
  {
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true },
    offerId: { type: Schema.Types.ObjectId, ref: 'JobOffer', required: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    questions: {
      type: [
        new Schema<AiQuestion>(
          {
            text: { type: String, required: true, trim: true, maxlength: 400 },
            prepSeconds: { type: Number, required: true, min: 10, max: 300 },
            answerSeconds: { type: Number, required: true, min: 30, max: 300 },
          },
          { _id: false },
        ),
      ],
      validate: { validator: (v: AiQuestion[]) => v.length >= 1 && v.length <= 6, message: '1 to 6 questions' },
    },
    answers: {
      type: [
        new Schema<AiAnswer>(
          {
            index: { type: Number, required: true, min: 0 },
            openedAt: { type: Date, required: true },
            answeredAt: { type: Date },
            mediaFileId: { type: Schema.Types.ObjectId },
            mimeType: { type: String },
            durationSeconds: { type: Number, min: 0, max: 600 },
            transcript: { type: String, maxlength: 6000 },
            transcriptSource: { type: String, enum: Object.values(TranscriptSource) },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    analysis: {
      type: new Schema<AiAnalysis>(
        {
          criteria: { relevance: score, skills: score, examples: score, clarity: score, motivation: score },
          perQuestion: [{ _id: false, index: Number, score: { type: Number, min: 1, max: 5 }, comment: { type: String, maxlength: 600 } }],
          overall: { type: Number, min: 0, max: 100, required: true },
          summary: { type: String, maxlength: 1500 },
          strengths: { type: [String], default: [] },
          concerns: { type: [String], default: [] },
          followUps: { type: [String], default: [] },
          source: { type: String, enum: ['AI', 'RULES'], required: true },
          incomplete: { type: Boolean },
          model: { type: String },
          analyzedAt: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    status: { type: String, enum: Object.values(AiInterviewStatus), default: AiInterviewStatus.INVITED },
    consentAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

schema.index({ applicationId: 1, createdAt: -1 }); // the interview of an application (a new one only after expiry)
schema.index({ offerId: 1 }); // a project manager's list for one offer
schema.index({ candidateId: 1, status: 1 }); // the agent's interviews to take

// Re-register on every evaluation (like Interview): `next dev` would otherwise keep an old schema.
if (mongoose.models.AiInterview) mongoose.deleteModel('AiInterview');
export const AiInterview: Model<AiInterviewDoc> = mongoose.model<AiInterviewDoc>('AiInterview', schema);
