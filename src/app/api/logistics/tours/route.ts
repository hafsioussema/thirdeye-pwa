import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { createTourBody, tourResponse } from '@/lib/logistics/delivery-schemas';
import { createTour, listTours } from '@/lib/logistics/tours';
import { z } from 'zod';

export const GET = route(
  { summary: "The caller's delivery runs", description: 'Latest first; at most 100.', access: [Role.COMPANY], response: z.array(tourResponse) },
  async ({ user }) => listTours(user),
);

export const POST = route(
  { summary: 'Plan a delivery run', description: 'Ready orders from one depot; the stops are put in the order that drives the least.', access: [Role.COMPANY], body: createTourBody, response: tourResponse, status: 201 },
  async ({ user, body }) => Response.json(await createTour(user, body), { status: 201 }),
);
