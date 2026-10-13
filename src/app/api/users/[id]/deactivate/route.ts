import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams, userResponse } from '@/lib/users/schemas';
import { deactivate } from '@/lib/users/service';

export const PATCH = route(
  {
    summary: 'Deactivate a user',
    description:
      'ADMIN: anyone except themselves. HR_MANAGER: PROJECT_MANAGER / SALES_PROMOTER only (404 otherwise). Deletes all their sessions, so access ends immediately.',
    access: [Role.ADMIN, Role.HR_MANAGER],
    params: idParams,
    response: userResponse,
  },
  async ({ user, params }) => deactivate(params.id, user),
);
