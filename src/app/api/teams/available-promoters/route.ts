import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { availablePromoterResponse, availablePromotersQuery } from '@/lib/teams/schemas';
import { listAvailablePromoters } from '@/lib/teams/service';

export const GET = route(
  {
    summary: 'Promoters that can join a team',
    description: 'Hired, active Sales Promoters (max 100). With `from` and `to`, promoters busy on one of those days are left out. Name and skills only.',
    access: [Role.PROJECT_MANAGER],
    query: availablePromotersQuery,
    response: z.array(availablePromoterResponse),
  },
  async ({ query }) => listAvailablePromoters(query),
);
