import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { approveWeek } from '@/lib/teams/hours';
import { hoursApprovalBody, hoursApprovalResponse } from '@/lib/teams/schemas';

export const POST = route(
  {
    summary: "Approve a promoter's week",
    description:
      "The calling Project Manager approves the hours of one promoter of their team for one week (Monday). Refused while a day is not over (409 `NOT_FINISHED`), while a day has a check-in without a departure (409 `HOURS_TO_FIX`) or when already approved (409 `ALREADY_APPROVED`). The days and minutes are copied as approved and the promoter is told the total.",
    access: [Role.PROJECT_MANAGER],
    body: hoursApprovalBody,
    response: hoursApprovalResponse,
    status: 201,
  },
  async ({ user, body }) => Response.json(await approveWeek(user, body.promoterId, body.week), { status: 201 }),
);
