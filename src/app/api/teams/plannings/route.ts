import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { planningResponse } from '@/lib/teams/schemas';
import { listPlannings } from '@/lib/teams/service';

export const GET = route(
  {
    summary: 'Plannings to reuse',
    description: "The caller's own job offers for promoters that are not over or closed: their days, daily hours and campaign, to fill in \"Add promoter\".",
    access: [Role.PROJECT_MANAGER],
    response: z.array(planningResponse),
  },
  async ({ user }) => listPlannings(user),
);
