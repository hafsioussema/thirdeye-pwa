import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationResponse } from '@/lib/applications/schemas';
import { rejectApplication } from '@/lib/applications/service';

export const PATCH = route(
  {
    summary: 'Reject an application',
    description: 'Change application status to REJECTED. Owner only. 409 if not in APPLIED or SHORTLISTED status.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: applicationResponse,
  },
  async ({ user, params }) => rejectApplication(user, params.id),
);
