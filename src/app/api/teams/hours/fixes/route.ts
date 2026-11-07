import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { setHoursFix } from '@/lib/teams/hours';
import { hoursFixBody, hoursFixResponse } from '@/lib/teams/schemas';

export const PUT = route(
  {
    summary: 'Set the hours of a day',
    description:
      "The calling Project Manager sets the minutes a promoter of their team worked on one day of an assignment (a forgotten check-out, a phone without battery), with the reason; `workedMin: null` removes the correction. Today or earlier only, never in an approved week (409 `WEEK_APPROVED`). The check-in is never changed; the promoter is told. 404 for anyone else's assignment.",
    access: [Role.PROJECT_MANAGER],
    body: hoursFixBody,
    response: hoursFixResponse,
  },
  async ({ user, body }) => setHoursFix(user, body),
);
