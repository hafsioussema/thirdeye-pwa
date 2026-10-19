import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { addStandBody, storeResponse } from '@/lib/stores/schemas';
import { addStand } from '@/lib/stores/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Add a stand to a store from a template',
    description:
      'A ready-made stand (counter, island, totem, endcap, pop-up or telecom) with its name, tagline and brand colours, shown on the plan and in the 3D walk. Promoters whose assignment place has the same name stand on it. Any Project Manager (the catalog is shared). 409 STAND_EXISTS if a stand with that name is already there. Add a logo with PATCH /api/stores/{id}/stands/{standId}.',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: addStandBody,
    response: storeResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await addStand(user, params.id, body)),
);
