import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationResponse } from '@/lib/applications/schemas';
import { shortlistApplication } from '@/lib/applications/service';

export const PATCH = route(
  {
    summary: 'Shortlist an application',
    description: 'Change application status from APPLIED to SHORTLISTED. Owner only. 409 if not in APPLIED status.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: applicationResponse,
  },
  async ({ user, params }) => shortlistApplication(user, params.id),
);
