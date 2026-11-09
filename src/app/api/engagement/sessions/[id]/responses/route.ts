import { Role } from '@/lib/auth/roles';
import { listResponses } from '@/lib/engagement/analytics';
import { idParams, responsesQuery } from '@/lib/engagement/schemas';
import { sessionFor } from '@/lib/engagement/scope';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: "Raw responses of a session (brand only)",
    description: 'Customer answers, newest first. Promoters, project managers and hypermarkets never receive this: they only get operational counters.',
    access: [Role.COMPANY],
    params: idParams,
    query: responsesQuery,
  },
  async ({ user, params, query }) => {
    await sessionFor(user, params.id, 'owner');
    return listResponses(user, params.id, query);
  },
);
