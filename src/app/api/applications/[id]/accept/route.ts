import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationResponse } from '@/lib/applications/schemas';
import { acceptApplication } from '@/lib/applications/service';

export const PATCH = route(
  {
    summary: 'Accept an application',
    description:
      'Change application status to ACCEPTED. Increments offer filledCount atomically. Sets offer to FILLED when headcount reached. Emits agent.hired. Owner only.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: applicationResponse,
  },
  async ({ user, params }) => acceptApplication(user, params.id),
);
