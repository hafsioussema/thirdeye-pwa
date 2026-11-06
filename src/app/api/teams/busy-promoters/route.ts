import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { busyPromoterResponse, day } from '@/lib/teams/schemas';
import { listBusyPromoters } from '@/lib/teams/service';

export const GET = route(
  {
    summary: 'Promoters busy on a period',
    description: 'Hired, active Sales Promoters already assigned on a day of [from, to], with the clashing dates, so the conflict is shown before adding them. No store, no manager.',
    access: [Role.PROJECT_MANAGER],
    query: z.strictObject({ from: day, to: day }).refine((q) => q.to >= q.from, { path: ['to'], message: 'must be on or after from' }),
    response: z.array(busyPromoterResponse),
  },
  async ({ query }) => listBusyPromoters(query),
);
