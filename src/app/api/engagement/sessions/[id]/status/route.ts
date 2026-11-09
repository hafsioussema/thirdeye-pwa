import { Role } from '@/lib/auth/roles';
import { idParams, sessionActionBody } from '@/lib/engagement/schemas';
import { changeSessionStatus } from '@/lib/engagement/sessions';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Change the state of a session',
    description:
      'schedule / unschedule / archive: the brand only. open / pause / resume / close: the brand or a user with the `operate` grant. ' +
      'Opening needs the session dates to allow it. Closing stops answers but never invalidates coupons already issued.',
    access: [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER],
    params: idParams,
    body: sessionActionBody,
  },
  async ({ user, params, body }) => changeSessionStatus(user, params.id, body.action),
);
