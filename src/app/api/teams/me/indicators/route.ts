import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { indicators } from '@/lib/teams/presence';
import { indicatorsResponse } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'Dashboard numbers',
    description: "Today's attendance and the promoters not checked in, team size, stores needing cover in the next 7 days, attendance of the last 30 days and store visits. Only the caller's team.",
    access: [Role.PROJECT_MANAGER],
    response: indicatorsResponse,
  },
  async ({ user }) => indicators(user),
);
