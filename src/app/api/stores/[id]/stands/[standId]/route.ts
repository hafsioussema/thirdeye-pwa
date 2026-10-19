import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { standParams, storeResponse, updateStandBody } from '@/lib/stores/schemas';
import { removeStand, updateStand } from '@/lib/stores/service';

export const PATCH = route(
  {
    summary: 'Customize a stand',
    description:
      "Its name (its spot in the 3D scan follows), template, tagline, colours, logo (an image uploaded to this store's folder, see POST /api/stores/{id}/scan/token; null removes it) or place on the drawn store. 409 STAND_EXISTS if the new name is taken.",
    access: [Role.PROJECT_MANAGER],
    params: standParams,
    body: updateStandBody,
    response: storeResponse,
  },
  async ({ user, params, body }) => updateStand(user, params.id, params.standId, body),
);

export const DELETE = route(
  {
    summary: 'Remove a stand from a store',
    description: 'Its logo and its spot in the 3D scan go too. Assignments keep their place name.',
    access: [Role.PROJECT_MANAGER],
    params: standParams,
    response: storeResponse,
  },
  async ({ user, params }) => removeStand(user, params.id, params.standId),
);
