import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { applicationListQuery, applicationListResponse } from '@/lib/applications/schemas';
import { listOwnApplications } from '@/lib/applications/service';

export const GET = route(
  {
    summary: 'List own applications',
    description: 'List applications created by the authenticated user, sorted by creation date descending.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    allowRestricted: true,
    query: applicationListQuery,
    response: applicationListResponse,
  },
  async ({ user, query }) => listOwnApplications(user, query),
);
