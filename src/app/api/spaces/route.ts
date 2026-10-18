import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createSpaceBody, spaceResponse } from '@/lib/spaces/schemas';
import { createSpace, listSpacesForStore } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'List promotional spaces in the store',
    description: 'Lists all promotional stands and commercial spaces in the callers store.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    response: z.array(spaceResponse),
  },
  async ({ user }) => listSpacesForStore(user),
);

export const POST = route(
  {
    summary: 'Create a promotional space',
    description: 'Adds a new stand to a store zone with dimensions and allowed activities.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    body: createSpaceBody,
    response: spaceResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createSpace(user, body)),
);
