import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { checkOut } from '@/lib/teams/presence';
import { checkOutBody, checkOutResponse } from '@/lib/teams/schemas';

export const POST = route(
  {
    summary: 'Check out at the end of the day',
    description:
      "The calling Sales Promoter leaves today's mission: the time worked (check-in to check-out) is what their project manager sees. Once a day (409 `ALREADY_CHECKED_OUT`), after checking in (409 `NOT_CHECKED_IN`). 404 for anyone else's assignment.",
    access: [Role.SALES_PROMOTER],
    body: checkOutBody,
    response: checkOutResponse,
  },
  async ({ user, body }) => checkOut(user, body.assignmentId, body.at),
);
