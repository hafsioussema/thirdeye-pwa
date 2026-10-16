import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { teamMemberResponse } from '@/lib/teams/schemas';
import { listMyTeam } from '@/lib/teams/service';

export const GET = route(
  {
    summary: "The caller's team",
    description: 'Planned, active and recently finished assignments of the calling Project Manager, earliest first. Only their own team.',
    access: [Role.PROJECT_MANAGER],
    response: z.array(teamMemberResponse),
  },
  async ({ user }) => listMyTeam(user),
);
