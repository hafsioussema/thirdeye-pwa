import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams, userResponse } from '@/lib/users/schemas';
import { hire } from '@/lib/users/service';

export const PATCH = route(
  {
    summary: 'Hire an applicant',
    description:
      'Target must be an active PROJECT_MANAGER (404 otherwise; sales promoters are hired at sign-up). 409 if already hired. Takes effect on their next request.',
    access: [Role.HR_MANAGER],
    params: idParams,
    response: userResponse,
  },
  async ({ user, params }) => hire(params.id, user),
);
