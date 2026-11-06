import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myDayReports } from '@/lib/teams/day-reports';
import { myDayReportsResponse } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'My end-of-day reports',
    description: "The calling Sales Promoter's days worked over the last 30 days, each with its report or none yet (which ones can still be written), and their totals.",
    access: [Role.SALES_PROMOTER],
    response: myDayReportsResponse,
  },
  async ({ user }) => myDayReports(user),
);
