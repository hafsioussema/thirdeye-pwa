import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createZoneBody, zoneResponse } from '@/lib/spaces/schemas';
import { createZone, listZonesForStore } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'List interior zones for store',
    description: 'Lists all floor zones defined in the caller store (entrance, aisles, etc.).',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    response: z.array(zoneResponse),
  },
  async ({ user }) => listZonesForStore(user),
);

export const POST = route(
  {
    summary: 'Create an interior zone in the store',
    description: 'Adds a new zone to the store.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    body: createZoneBody,
    response: zoneResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createZone(user, body)),
);
