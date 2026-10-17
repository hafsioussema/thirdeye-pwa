import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { applicationResponse } from '@/lib/applications/schemas';
import { withdrawApplication } from '@/lib/applications/service';

export const DELETE = route(
  {
    summary: 'Withdraw an application',
    description: 'Withdraw own application. Only APPLIED or SHORTLISTED can be withdrawn. 409 otherwise.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    params: idParams,
    response: applicationResponse,
  },
  async ({ user, params }) => withdrawApplication(user, params.id),
);
