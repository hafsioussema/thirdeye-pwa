import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { memberDetail } from '@/lib/teams/presence';
import { memberDetailResponse } from '@/lib/teams/schemas';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'A promoter of the team',
    description:
      "A promoter (`id` is the promoter's user id) and every assignment they had with the caller, with attendance per assignment and their last 14 working days. 404 when they never were in the caller's team.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: memberDetailResponse,
  },
  async ({ user, params }) => memberDetail(user, params.id),
);
