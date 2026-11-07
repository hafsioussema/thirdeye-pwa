import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeToday } from '@/lib/teams/attendance';
import { weekHours } from '@/lib/teams/hours';
import { weekHoursResponse, weekQuery } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: "My team's hours of a week",
    description:
      "The caller's team hours for one week (Monday to Sunday; this week by default), one block per promoter: each working day with arrival, departure, the correction the caller set and the minutes that count, and whether the week is approved, still running, has a day without a departure to fix, or is ready to approve.",
    access: [Role.PROJECT_MANAGER],
    query: weekQuery,
    response: weekHoursResponse,
  },
  async ({ user, query }) => weekHours(user, query.start ?? storeToday()),
);
