import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { listProposals } from '@/lib/engagement/ai/proposals';
import { PROPOSAL_STATUSES } from '@/models/EngagementProposal';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Suggestions saved by the AI analyst',
    access: [Role.COMPANY],
    query: z.strictObject({ status: z.enum(PROPOSAL_STATUSES).optional(), runId: z.string().regex(/^[a-f\d]{24}$/i).optional() }),
  },
  async ({ user, query }) => listProposals(user, query),
);
