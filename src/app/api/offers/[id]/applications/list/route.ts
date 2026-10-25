import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationListQuery, applicationListResponse } from '@/lib/applications/schemas';
import { listOfferApplications } from '@/lib/applications/service';

export const GET = route(
  {
    summary: 'List applications for an offer',
    description: 'List applications for an owned offer, sorted by score descending then creation date. Owner only.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    query: applicationListQuery,
    response: applicationListResponse,
  },
  async ({ user, params, query }) => listOfferApplications(user, params.id, query),
);
