import { z } from 'zod';
import { AiInterviewStatus, TranscriptSource } from '@/models/AiInterview';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

const application = objectId.describe("An APPLIED or SHORTLISTED application on one of the caller's offers");
export const previewBody = z.strictObject({ applicationId: application });
export const inviteBody = z.strictObject({
  applicationId: application,
  questions: z
    .array(z.string().trim().min(10, 'at least 10 characters').max(300))
    .min(1)
    .max(6)
    .optional()
    .describe('The questions the project manager reviewed and edited. Left out: AI questions written now.'),
});
export const previewResponse = z.object({
  questions: z.array(z.string()),
  source: z.enum(['AI', 'RULES']).describe('RULES: AI unavailable, questions from the question bank'),
});
export const offerQuery = z.strictObject({ offerId: objectId });
export const startBody = z.strictObject({ consent: z.literal(true).describe('The agent agrees to be recorded and to have the answers analysed by AI') });
export const answerParams = z.strictObject({ id: objectId, index: z.coerce.number().int().min(0).max(5) });

const status = z.enum(Object.values(AiInterviewStatus) as [AiInterviewStatus, ...AiInterviewStatus[]]);

export const candidateResponse = z.object({
  id: z.string(),
  applicationId: z.string(),
  offerId: z.string(),
  offerTitle: z.string().nullable(),
  status,
  expiresAt: z.string(),
  questionCount: z.number(),
  answered: z.number(),
  prepSeconds: z.number(),
  answerSeconds: z.number(),
});

export const candidateListResponse = z.object({ items: z.array(candidateResponse) });

const score = z.number().min(1).max(5);
export const ownerResponse = candidateResponse.extend({
  candidateId: z.string(),
  consentAt: z.string().nullable(),
  questions: z.array(
    z.object({
      index: z.number(),
      text: z.string(),
      answeredAt: z.string().nullable(),
      durationSeconds: z.number().nullable(),
      transcript: z.string().nullable(),
      transcriptSource: z.enum(Object.values(TranscriptSource) as [TranscriptSource, ...TranscriptSource[]]).nullable(),
      hasMedia: z.boolean(),
      mediaType: z.string().nullable().describe('video/webm, video/mp4, or audio/... when there was no camera'),
    }),
  ),
  analysis: z
    .object({
      criteria: z.object({ relevance: score, skills: score, examples: score, clarity: score, motivation: score }),
      perQuestion: z.array(z.object({ index: z.number(), score: score.optional(), comment: z.string() })),
      overall: z.number(),
      summary: z.string(),
      strengths: z.array(z.string()),
      concerns: z.array(z.string()),
      followUps: z.array(z.string()),
      source: z.enum(['AI', 'RULES']).describe('RULES: the model was unavailable, scores come from answer length only'),
      incomplete: z.boolean().optional().describe('Some recordings could not be transcribed: the scores mean nothing, run the analysis again'),
      model: z.string().optional(),
      analyzedAt: z.string(),
    })
    .nullable(),
});

export const ownerListResponse = z.object({ items: z.array(ownerResponse) });

export const questionResponse = z.union([
  z.object({
    done: z.literal(false),
    index: z.number(),
    total: z.number(),
    text: z.string(),
    prepSeconds: z.number(),
    answerSeconds: z.number(),
    elapsedSeconds: z.number().describe('Seconds since the question was first opened (after a reload)'),
  }),
  z.object({ done: z.literal(true), answered: z.number(), total: z.number() }),
]);

export const answerResponse = z.object({ done: z.boolean(), answered: z.number(), total: z.number() });

export type OwnerAiInterview = z.infer<typeof ownerResponse>;
export type CandidateAiInterview = z.infer<typeof candidateResponse>;
