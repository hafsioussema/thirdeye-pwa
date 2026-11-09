import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeToday } from '@/lib/teams/attendance';
import { weekQuery, weekResponse } from '@/lib/teams/schemas';
import { weekPlan } from '@/lib/teams/service';

export const GET = route(
  {
    summary: 'Week planner',
    description: "Who of the caller's team works each day of a week (Monday to Sunday, the week of `start`), and the stores needing cover from today on.",
    access: [Role.PROJECT_MANAGER],
    query: weekQuery,
    response: weekResponse,
  },
  async ({ user, query }) => weekPlan(user, query.start ?? storeToday()),
);
