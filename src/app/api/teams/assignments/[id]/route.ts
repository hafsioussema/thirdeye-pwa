import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { teamMemberResponse, updateAssignmentBody } from '@/lib/teams/schemas';
import { updateAssignment } from '@/lib/teams/service';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Change an assignment (days, stand)',
    description:
      "Its first day (only before it starts), its last day (today or later) and its stand in the same store (it takes that stand's spot on the plan). 409 `ASSIGNMENT_CONFLICT` if the promoter is busy on the new days, 409 if it is over or just changed, 404 for anything outside the caller's team. To put someone else on it, use replace.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: updateAssignmentBody,
    response: teamMemberResponse,
  },
  async ({ user, params, body }) => updateAssignment(user, params.id, body),
);
