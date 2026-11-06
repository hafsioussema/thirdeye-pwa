import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { dayAttendance } from '@/lib/teams/presence';
import { dayAttendanceResponse, dayQuery } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: "Who checked in on a day",
    description:
      "Every promoter of the caller's team working on `day` (today, store time, by default) with their check-in: present, late (after 15 minutes), not checked in yet once the shift started (`missing`), absent once it is over, not started (`due`). Only the caller's team.",
    access: [Role.PROJECT_MANAGER],
    query: dayQuery,
    response: dayAttendanceResponse,
  },
  async ({ user, query }) => dayAttendance(user, query.day),
);
