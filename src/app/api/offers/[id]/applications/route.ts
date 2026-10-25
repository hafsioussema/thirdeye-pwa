import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationCreateBody, applicationResponse } from '@/lib/applications/schemas';
import { createApplication } from '@/lib/applications/service';

export const POST = route(
  {
    summary: 'Apply to an offer',
    description:
      'Create an application. Requires hired status. Role must match targetRole. Level must be >= minLevel. Score is computed. 409 if already applied.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    params: idParams,
    body: applicationCreateBody,
    response: applicationResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await createApplication(user, params.id, body)),
);
