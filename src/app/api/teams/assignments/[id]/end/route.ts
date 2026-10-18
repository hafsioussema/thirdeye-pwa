import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { teamMemberResponse } from '@/lib/teams/schemas';
import { endAssignment } from '@/lib/teams/service';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'End or cancel an assignment',
    description: "A planned assignment is cancelled, an active one ends today; 409 if it is already over. 404 for anything outside the caller's team.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: teamMemberResponse,
  },
  async ({ user, params }) => endAssignment(user, params.id),
);
