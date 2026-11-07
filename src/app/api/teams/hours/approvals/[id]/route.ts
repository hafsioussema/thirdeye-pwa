import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { reopenWeek } from '@/lib/teams/hours';
import { hoursApprovalResponse } from '@/lib/teams/schemas';
import { idParams } from '@/lib/users/schemas';

export const DELETE = route(
  {
    summary: 'Reopen an approved week',
    description: "The calling Project Manager takes back an approval of their team's hours, so its days can be corrected again. 404 for anyone else's.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: hoursApprovalResponse,
  },
  async ({ user, params }) => reopenWeek(user, params.id),
);
