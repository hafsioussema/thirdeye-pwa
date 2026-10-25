import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { requestSpaceBody, spaceResponse } from '@/lib/campaigns/schemas';
import { listSpaces, requestSpace } from '@/lib/campaigns/spaces';
import { created, route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: "A campaign's booked stands",
    description: 'Newest first, with their booking status and, once accepted, the expense they created.',
    access: [Role.COMPANY],
    params: idParams,
    response: z.array(spaceResponse),
  },
  async ({ user, params }) => listSpaces(user, params.id),
);

export const POST = route(
  {
    summary: 'Book a stand for a campaign',
    description:
      'Sends a booking request to the marketplace, for days within the campaign\'s remaining period. 409 `CAMPAIGN_LOCKED` once archived or over, ' +
      '`STAND_TYPE_NOT_ALLOWED` when the stand refuses the campaign\'s type, `STAND_UNAVAILABLE` when already booked.',
    access: [Role.COMPANY],
    params: idParams,
    body: requestSpaceBody,
    response: spaceResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await requestSpace(user, params.id, body)),
);
