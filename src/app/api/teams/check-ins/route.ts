import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { checkIn } from '@/lib/teams/presence';
import { checkInBody, checkInResponse } from '@/lib/teams/schemas';

export const POST = route(
  {
    summary: 'Check in on today\'s mission',
    description:
      "The calling Sales Promoter checks in on today's day of one of their own assignments, from 2 hours before the shift to its end, once a day (409 `ALREADY_CHECKED_IN`, `TOO_EARLY`, `SHIFT_OVER`, `NOT_TODAY`). Only the distance to the stand's pin is kept, never the position. 404 for anyone else's assignment.",
    access: [Role.SALES_PROMOTER],
    body: checkInBody,
    response: checkInResponse,
    status: 201,
  },
  async ({ user, body }) => Response.json(await checkIn(user, body), { status: 201 }),
);
