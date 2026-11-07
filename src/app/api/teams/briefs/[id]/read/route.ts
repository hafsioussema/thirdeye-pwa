import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { readBrief } from '@/lib/teams/briefs';
import { myBriefResponse } from '@/lib/teams/schemas';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Mark a brief as read',
    description: 'The calling Sales Promoter read a brief they received ("Bien reçu"); the first time is kept. 404 for a brief not sent to them.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    response: myBriefResponse,
  },
  async ({ user, params }) => readBrief(user, params.id),
);
