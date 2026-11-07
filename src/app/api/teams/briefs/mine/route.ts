import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myBriefs } from '@/lib/teams/briefs';
import { myBriefResponse } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'Briefs I received',
    description: "The calling Sales Promoter's briefs of the last 30 days, unread first.",
    access: [Role.SALES_PROMOTER],
    response: z.array(myBriefResponse),
  },
  async ({ user }) => myBriefs(user),
);
