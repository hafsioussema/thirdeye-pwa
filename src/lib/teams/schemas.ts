import { z } from 'zod';
import { isRealDay } from './days';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

/** A calendar day, "YYYY-MM-DD". */
export const day = z.string().refine(isRealDay, 'must be a real day as YYYY-MM-DD');

/** The PM never sends their own id: the team owner is always the caller. */
export const createAssignmentBody = z
  .strictObject({
    promoterId: objectId,
    startsAt: day,
    endsAt: day.describe('Last working day, inclusive'),
    place: z.string().trim().min(1).max(120).optional(),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' });

/** Both or neither: with a period, promoters busy during it are left out. */
export const availablePromotersQuery = z
  .strictObject({ from: day.optional(), to: day.optional() })
  .refine((q) => !q.from === !q.to, { message: 'from and to go together' })
  .refine((q) => !q.from || !q.to || q.to >= q.from, { path: ['to'], message: 'must be on or after from' });

// Response shapes (documentation only). Keep in sync with toMember / toAvailable in service.ts.
export const assignmentStatus = z.enum(['planned', 'active', 'finished', 'ended', 'cancelled']);

export const teamMemberResponse = z.object({
  id: z.string().describe('Assignment id'),
  status: assignmentStatus,
  startsAt: z.string(),
  endsAt: z.string(),
  place: z.string().nullable(),
  promoter: z.object({
    id: z.string(),
    name: z.string(),
    skills: z.array(z.string()),
    isActive: z.boolean().describe('false once HR deactivated the account'),
    phone: z.string().nullable().describe('Only while the assignment is planned or active'),
  }),
});

export const availablePromoterResponse = z.object({ id: z.string(), name: z.string(), skills: z.array(z.string()) });

// Shared with client components (this file has no server-only imports).
export type TeamMember = z.infer<typeof teamMemberResponse>;
export type AvailablePromoter = z.infer<typeof availablePromoterResponse>;
