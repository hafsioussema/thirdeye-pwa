import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { colleagueResponse, swapColleaguesQuery } from '@/lib/teams/schemas';
import { swapColleagues } from '@/lib/teams/swaps';

export const GET = route(
  {
    summary: 'Colleagues who could take my day',
    description: "Promoters of the same project manager's team who are free on that day of the caller's mission (no mission, no day they cannot work). Names only.",
    access: [Role.SALES_PROMOTER],
    query: swapColleaguesQuery,
    response: z.array(colleagueResponse),
  },
  async ({ user, query }) => swapColleagues(user, query.assignmentId, query.day),
);
