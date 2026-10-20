import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createPlace, listPlaces } from '@/lib/logistics/assets';
import { createPlaceBody, placeResponse } from '@/lib/logistics/schemas';

export const GET = route(
  { summary: "The caller's depots and sites", description: 'Archived places are left out.', access: [Role.COMPANY], response: z.array(placeResponse) },
  async ({ user }) => listPlaces(user),
);

export const POST = route(
  { summary: 'Add a depot or a site', access: [Role.COMPANY], body: createPlaceBody, response: placeResponse, status: 201 },
  async ({ user, body }) => created(await createPlace(user, body)),
);
