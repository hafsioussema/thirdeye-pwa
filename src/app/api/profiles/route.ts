import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { profileListResponse, profileQuery } from '@/lib/profiles/schemas';
import { listProfiles } from '@/lib/profiles/service';

export const GET = route(
  {
    summary: 'Search professional profiles',
    description: 'HR managers and admins can search staff profiles. Project-manager relation scope is deferred to T4/T5.',
    access: [Role.HR_MANAGER, Role.ADMIN],
    query: profileQuery,
    response: profileListResponse,
  },
  async ({ user, query }) => {
    const near = query.near?.split(',').map(Number) as [number, number] | undefined;
    return listProfiles(user, { ...query, near });
  },
);
