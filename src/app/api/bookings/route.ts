import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { bookingResponse, createBookingBody } from '@/lib/spaces/schemas';
import { createBookingRequest, listBookingsForUser } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'List bookings for user',
    description: 'Lists all booking requests for the caller (Hypermarket owner or Company brand).',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    response: z.array(bookingResponse),
  },
  async ({ user }) => listBookingsForUser(user),
);

export const POST = route(
  {
    summary: 'Create a space booking request',
    description: 'Submits a new booking request for an active promotional space with availability check.',
    access: [Role.COMPANY],
    body: createBookingBody,
    response: bookingResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createBookingRequest(user, body)),
);
