import mongoose, { Model, Schema, Types } from 'mongoose';

export const AI_RUN_STATUSES = ['running', 'completed', 'failed'] as const;
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

export interface AiToolCall {
  name: string;
  /** Compact, user-visible summary of the input (never customer text). */
  input: string;
  /** Compact summary of what came back ("3 sessions", "20 comments"). */
  output: string;
  ok: boolean;
  ms: number;
}

export interface AiReport {
  summary: string;
  findings: { kind: 'observed' | 'hypothesis'; text: string; sessionIds: string[]; figures: string[] }[];
  recommendations: { title: string; detail: string; sessionIds: string[] }[];
  limits: string[];
}

/** A run of the analyst: the question, the tool activity users may see, the final report. No private chain-of-thought. */
export interface EngagementAiRunDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  userId: Types.ObjectId;
  question: string;
  filters: { campaignId?: string; sessionIds?: string[]; from?: string; to?: string };
  status: AiRunStatus;
  model: string;
  promptVersion: string;
  /** Hash of company + question + filters + model + prompt version + data revision: identical analyses reuse a result. */
  cacheKey: string;
  toolCalls: AiToolCall[];
  report?: AiReport | null;
  errorCode?: string | null;
  steps: number;
  usage?: { inputTokens?: number; outputTokens?: number } | null;
  /** Set when this run was served from an earlier identical one. */
  reusedFrom?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementAiRunDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    question: { type: String, required: true, maxlength: 600 },
    filters: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: AI_RUN_STATUSES, default: 'running' },
    model: { type: String, required: true },
    promptVersion: { type: String, required: true },
    cacheKey: { type: String, required: true },
    toolCalls: { type: Schema.Types.Mixed, default: () => [] },
    report: { type: Schema.Types.Mixed, default: null },
    errorCode: { type: String, default: null },
    steps: { type: Number, default: 0 },
    usage: { type: Schema.Types.Mixed, default: null },
    reusedFrom: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, createdAt: -1 });
schema.index({ companyId: 1, cacheKey: 1, status: 1, createdAt: -1 });

if (mongoose.models.EngagementAiRun) mongoose.deleteModel('EngagementAiRun');
export const EngagementAiRun: Model<EngagementAiRunDoc> = mongoose.model<EngagementAiRunDoc>('EngagementAiRun', schema);
