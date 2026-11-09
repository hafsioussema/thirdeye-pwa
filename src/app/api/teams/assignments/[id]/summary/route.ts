import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { missionSummaryResponse } from '@/lib/teams/schemas';
import { missionSummary } from '@/lib/teams/summary';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'Mission summary',
    description:
      "One assignment of the caller's team, summed up (final once over, so far before): attendance and hours that count (corrections included), sales, contacts and samples reported against the daily goals, stand photos, store checks of that stand during the mission, the evaluation, and one line per day. 404 for anyone else's.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: missionSummaryResponse,
  },
  async ({ user, params }) => missionSummary(user, params.id),
);
