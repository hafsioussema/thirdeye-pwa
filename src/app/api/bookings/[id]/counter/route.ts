import { Role } from '@/lib/auth/roles';
import { syncBooking } from '@/lib/campaigns/spaces';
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
  async ({ user, params, body }) => {
    const booking = await counterBooking(user, params.id, body);
    await syncBooking(params.id); // a campaign's stand: expense and contract as soon as it is accepted
    return booking;
  },
);
