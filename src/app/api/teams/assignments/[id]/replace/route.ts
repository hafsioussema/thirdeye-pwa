import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { replaceAssignmentBody, replaceResponse } from '@/lib/teams/schemas';
import { replace } from '@/lib/teams/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Replace a promoter on an assignment',
    description:
      "Another hired, active promoter takes the same store and place from `from` (today if left out) to the original last day; the original stops the day before, or is cancelled if the replacement starts on its first day. 409 `ASSIGNMENT_CONFLICT` if the new promoter is busy then, 409 if the assignment is over or just changed, 404 for anything outside the caller's team. A failed replacement changes nothing.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: replaceAssignmentBody,
    response: replaceResponse,
  },
  async ({ user, params, body }) => replace(user, params.id, body),
);
