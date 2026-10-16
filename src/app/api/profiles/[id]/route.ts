import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { profileParams, profileResponse } from '@/lib/profiles/schemas';
import { getProfile } from '@/lib/profiles/service';

export const GET = route(
  {
    summary: 'Get a professional profile',
    description: 'Admins can see all profiles; HR managers can see project managers and sales promoters. Project-manager relation scope is deferred to T4/T5.',
    access: [Role.HR_MANAGER, Role.ADMIN],
    params: profileParams,
    response: profileResponse,
  },
  async ({ user, params }) => getProfile(user, params.id),
);
