import { bookingListQuery } from '@/lib/spaces/list-query';
import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { bookingResponse, createBookingBody } from '@/lib/spaces/schemas';
import { createBookingRequest, listBookingsForUser, pageBookingsForUser } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'List bookings for user',
    description: 'Lists all booking requests for the caller (Hypermarket owner or Company brand).',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    query: bookingListQuery,
    response: z.union([z.array(bookingResponse),z.object({items:z.array(bookingResponse),total:z.number(),page:z.number(),pageSize:z.number()})]),
  },
  async ({ user, query }) => query.page ? pageBookingsForUser(user,query) : listBookingsForUser(user,query),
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
