import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myUnavailabilityResponse, unavailabilityBody } from '@/lib/teams/schemas';
import { addUnavailability, myUnavailability } from '@/lib/teams/unavailability';

export const GET = route(
  {
    summary: "Days I can't work",
    description: "The calling Sales Promoter's coming periods they said they cannot work, earliest first.",
    access: [Role.SALES_PROMOTER],
    response: z.array(myUnavailabilityResponse),
  },
  async ({ user }) => myUnavailability(user),
);

export const POST = route(
  {
    summary: "Say I can't work on some days",
    description:
      'The calling Sales Promoter says they cannot work from `startsAt` to `endsAt` (today or later, 92 days at most). Project managers then do not get them as free and cannot add them to a mission on those days (409 `PROMOTER_UNAVAILABLE`); they see the dates only. Refused over a day of one of their missions (409 `HAS_MISSION`: report an absence on it instead) a colleague\'s day they agreed to take (409 `HAS_SWAP`) or another of their periods (409 `OVERLAP`).',
    access: [Role.SALES_PROMOTER],
    body: unavailabilityBody,
    response: myUnavailabilityResponse,
    status: 201,
  },
  async ({ user, body }) => Response.json(await addUnavailability(user, body), { status: 201 }),
);
