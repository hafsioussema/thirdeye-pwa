import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myHours } from '@/lib/teams/hours';
import { myHoursResponse } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'My hours',
    description: "The calling Sales Promoter's hours of the last 6 weeks, latest first: each day worked with arrival, departure, the minutes that count and their manager's note when corrected, and whether the week was approved.",
    access: [Role.SALES_PROMOTER],
    response: myHoursResponse,
  },
  async ({ user }) => myHours(user),
);
