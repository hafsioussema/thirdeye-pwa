import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { bookingResponse, idParams, respondBookingBody } from '@/lib/spaces/schemas';
import { respondToBooking } from '@/lib/spaces/service';

export const PATCH = route(
  {
    summary: 'Respond to booking request',
    description: 'Accept, refuse or counter-offer a pending space booking request.',
    access: [Role.HYPERMARKET],
    params: idParams,
    body: respondBookingBody,
    response: bookingResponse,
  },
  async ({ user, params, body }) => respondToBooking(user, params.id, body),
);
