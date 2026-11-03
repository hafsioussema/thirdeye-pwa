import { z } from 'zod';
import { InterviewStatus, MeetProvider } from '@/models/Interview';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

/** A video link the candidate opens in their browser: https only, so a pasted link can't run script. */
const meetUrl = z
  .string()
  .trim()
  .max(300)
  .url()
  .refine((u) => u.startsWith('https://'), 'must start with https://')
  .describe('Google Meet, Teams, Zoom... link. Empty: the app makes a Jitsi Meet room (meet.jit.si).');

const scheduledAt = z.iso.datetime({ offset: true }).describe('Start of the interview, ISO 8601 with time zone');

export const createInterviewBody = z.strictObject({
  candidateId: objectId.describe('A project manager applicant HR has not hired yet'),
  scheduledAt,
  durationMinutes: z.number().int().min(15).max(180).default(30),
  meetUrl: meetUrl.optional(),
  note: z.string().trim().max(500).optional(),
});

/** Move, change the link or the note, mark it done or cancel it. At least one field. */
export const updateInterviewBody = z
  .strictObject({
    scheduledAt: scheduledAt.optional(),
    durationMinutes: z.number().int().min(15).max(180).optional(),
    meetUrl: meetUrl.optional(),
    note: z.string().trim().max(500).optional(),
    status: z.enum([InterviewStatus.DONE, InterviewStatus.CANCELLED]).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to update');

export const interviewQuery = z.strictObject({ candidateId: objectId.optional() });

export const interviewResponse = z.object({
  id: z.string(),
  candidateId: z.string(),
  candidateName: z.string().nullable(),
  hrName: z.string().nullable(),
  scheduledAt: z.string(),
  durationMinutes: z.number(),
  meetUrl: z.string(),
  provider: z.enum(Object.values(MeetProvider) as [MeetProvider, ...MeetProvider[]]),
  note: z.string().nullable(),
  status: z.enum(Object.values(InterviewStatus) as [InterviewStatus, ...InterviewStatus[]]),
});

export const interviewListResponse = z.object({ items: z.array(interviewResponse) });

export type CreateInterviewBody = z.infer<typeof createInterviewBody>;
export type UpdateInterviewBody = z.infer<typeof updateInterviewBody>;
export type PublicInterview = z.infer<typeof interviewResponse>;
