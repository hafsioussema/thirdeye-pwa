import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeToday } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { attendanceCsv } from '@/lib/teams/presence';
import { periodQuery } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'Export the hours (CSV)',
    description:
      "The caller's team hours over a period (the last 30 days by default, 92 days at most), one line per promoter and working day: store, stand, shift, arrival, departure, time worked, attendance, minutes late, off site, absence reported. A CSV for Excel (semicolons, UTF-8 with a byte order mark), downloaded as a file.",
    access: [Role.PROJECT_MANAGER],
    query: periodQuery,
  },
  async ({ user, query }) => {
    const to = query.to ?? storeToday();
    const from = query.from ?? dayString(addDays(toDay(to), -29));
    return new Response(await attendanceCsv(user, from, to), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="team-hours-${from}-to-${to}.csv"`, 'Cache-Control': 'private, no-store' },
    });
  },
);
