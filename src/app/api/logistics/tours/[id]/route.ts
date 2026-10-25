import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { tourResponse, updateTourBody } from '@/lib/logistics/delivery-schemas';
import { getTour, updateTour } from '@/lib/logistics/tours';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  { summary: 'One delivery run, with the driver position and arrival estimates', access: [Role.COMPANY], params: idParams, response: tourResponse },
  async ({ user, params }) => getTour(user, params.id),
);

export const PATCH = route(
  {
    summary: 'Change a run: stops order, driver, cost, start or finish',
    description: 'start: every picked piece goes in transit to its site. costCents (TND) is shared between the orders.',
    access: [Role.COMPANY],
    params: idParams,
    body: updateTourBody,
    response: tourResponse,
  },
  async ({ user, params, body }) => updateTour(user, params.id, body),
);
