import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { bookingResponse, idParams, counterBookingBody } from '@/lib/spaces/schemas';
import { counterBooking } from '@/lib/spaces/service';

export const PATCH = route(
  {
    summary: 'Counter or answer booking offer',
    description: 'Accept, counter-offer or cancel a booking in negotiation (for brand/company).',
    access: [Role.COMPANY],
    params: idParams,
    body: counterBookingBody,
    response: bookingResponse,
  },
  async ({ user, params, body }) => counterBooking(user, params.id, body),
);
