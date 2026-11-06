import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { reportAbsence } from '@/lib/teams/presence';
import { absenceBody, absenceResponse } from '@/lib/teams/schemas';

export const POST = route(
  {
    summary: 'Report that I cannot come',
    description:
      'The calling Sales Promoter cannot come on a day of their mission (today or later, not after checking in, 409 `ALREADY_CHECKED_IN`): the project manager is notified at once with the reason and finds cover. Once per day (409 `ALREADY_REPORTED`). 404 for anyone else\'s assignment.',
    access: [Role.SALES_PROMOTER],
    body: absenceBody,
    response: absenceResponse,
    status: 201,
  },
  async ({ user, body }) => Response.json(await reportAbsence(user, body), { status: 201 }),
);
