import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationStatusBody, applicationResponse } from '@/lib/applications/schemas';
import { acceptApplication, rejectApplication } from '@/lib/applications/service';

export const PATCH = route(
  {
    summary: 'Decide an application',
    description: 'Accept or reject an application belonging to an offer owned by the current project manager.',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: applicationStatusBody,
    response: applicationResponse,
  },
  async ({ user, params, body }) => (body.status === 'ACCEPTED' ? acceptApplication(user, params.id) : rejectApplication(user, params.id)),
);
