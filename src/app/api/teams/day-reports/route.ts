import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeToday } from '@/lib/teams/attendance';
import { saveDayReport, teamDayReports } from '@/lib/teams/day-reports';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { dayReportBody, dayReportResponse, periodQuery, teamDayReportsResponse } from '@/lib/teams/schemas';

export const PUT = route(
  {
    summary: 'Write my end-of-day report',
    description:
      "The calling Sales Promoter writes or corrects the report of a day they worked on one of their assignments (a day they checked in, today or the 3 days before; 409 `NOT_CHECKED_IN`): shoppers spoken to, samples, units sold, stock left, a note. A low or empty stock notifies their project manager. 404 for anyone else's assignment.",
    access: [Role.SALES_PROMOTER],
    body: dayReportBody,
    response: dayReportResponse,
  },
  async ({ user, body }) => saveDayReport(user, body),
);

export const GET = route(
  {
    summary: "My team's end-of-day reports",
    description: "The end-of-day reports of the caller's team over a period (the last 30 days by default, 92 days at most): totals, figures per day, each report with its promoter and store, and how many days worked have no report.",
    access: [Role.PROJECT_MANAGER],
    query: periodQuery,
    response: teamDayReportsResponse,
  },
  async ({ user, query }) => {
    const to = query.to ?? storeToday();
    return teamDayReports(user, query.from ?? dayString(addDays(toDay(to), -29)), to);
  },
);
