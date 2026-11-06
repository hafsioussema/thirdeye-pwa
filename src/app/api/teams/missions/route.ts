import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myMissions } from '@/lib/teams/presence';
import { myMissionsResponse } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: "The caller's missions",
    description: "The calling Sales Promoter's team assignments today (with their check-in and whether one is taken now) and in the next 7 days.",
    access: [Role.SALES_PROMOTER],
    response: myMissionsResponse,
  },
  async ({ user }) => myMissions(user),
);
