import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { attendanceReport } from '@/lib/teams/presence';
import { attendanceReportResponse, periodQuery } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'Attendance and coverage report',
    description:
      "Attendance of the caller's team over a period (the last 30 days by default, 92 days at most): per promoter present, late, absent, attendance and punctuality rates; per store, on how many planned days someone checked in.",
    access: [Role.PROJECT_MANAGER],
    query: periodQuery,
    response: attendanceReportResponse,
  },
  async ({ user, query }) => {
    const to = query.to ?? storeToday();
    return attendanceReport(user, query.from ?? dayString(addDays(toDay(to), -29)), to);
  },
);
