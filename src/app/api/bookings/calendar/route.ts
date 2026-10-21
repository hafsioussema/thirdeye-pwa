import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getBookingCalendar } from '@/lib/spaces/service';

const calendarQuery = z.strictObject({
  spaceId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
});

export const GET = route(
  {
    summary: 'Get calendar slot bookings',
    description: 'Returns confirmed and pending booking periods for availability visualization.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    query: calendarQuery,
    response: z.array(
      z.object({
        id: z.string(),
        spaceId: z.string(),
        startsAt: z.date(),
        endsAt: z.date(),
        status: z.string(),
      }),
    ),
  },
  async ({ user, query }) => getBookingCalendar(user, query?.spaceId),
);
