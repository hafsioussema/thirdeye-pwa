import { Role } from '@/lib/auth/roles';
import { spaceParams, spaceResponse } from '@/lib/campaigns/schemas';
import { cancelSpace } from '@/lib/campaigns/spaces';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Cancel a booked stand',
    description: 'Cancels the booking at the marketplace. An expense already created at acceptance is kept. 409 `BOOKING_CLOSED` when already refused or cancelled, `CONTRACT_SIGNED` once both parties signed its contract.',
    access: [Role.COMPANY],
    params: spaceParams,
    response: spaceResponse,
  },
  async ({ user, params }) => cancelSpace(user, params.id, params.spaceId),
);
