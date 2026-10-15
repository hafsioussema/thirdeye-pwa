import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createAssignmentBody, teamMemberResponse } from '@/lib/teams/schemas';
import { assign } from '@/lib/teams/service';

export const POST = route(
  {
    summary: "Add a promoter to the caller's team",
    description:
      'The promoter must be a hired, active Sales Promoter (404 otherwise). The period starts today or later and may not overlap another assignment of that promoter (409 `ASSIGNMENT_CONFLICT`).',
    access: [Role.PROJECT_MANAGER],
    body: createAssignmentBody,
    response: teamMemberResponse,
    status: 201,
  },
  async ({ user, body }) => created(await assign(user, body)),
);
