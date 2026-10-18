import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { noContent, route } from '@/lib/http/route';
import { idParams, spaceResponse, updateSpaceBody } from '@/lib/spaces/schemas';
import { deleteSpace, updateSpace } from '@/lib/spaces/service';

export const PATCH = route(
  {
    summary: 'Update promotional space',
    description: 'Updates dimensions, status or details of a promotional space.',
    access: [Role.HYPERMARKET],
    params: idParams,
    body: updateSpaceBody,
    response: spaceResponse,
  },
  async ({ user, params, body }) => updateSpace(user, params.id, body),
);

export const DELETE = route(
  {
    summary: 'Delete promotional space',
    description: 'Deletes a space if it has no active or upcoming bookings.',
    access: [Role.HYPERMARKET],
    params: idParams,
    response: z.object({ success: z.boolean() }),
  },
  async ({ user, params }) => {
    await deleteSpace(user, params.id);
    return noContent();
  },
);
