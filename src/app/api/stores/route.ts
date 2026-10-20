import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createStoreBody, storeResponse } from '@/lib/stores/schemas';
import { createStore, listStores } from '@/lib/stores/service';

export const GET = route(
  {
    summary: 'The shared store catalog',
    description: 'Every store any Project Manager added from the map, by name, with its 3D scan when there is one. Teams and visits are not part of it.',
    access: [Role.PROJECT_MANAGER],
    response: z.array(storeResponse),
  },
  async ({ user }) => listStores(user),
);

export const POST = route(
  {
    summary: 'Add a real store to the catalog',
    description: 'A store found on the map (name, pin, optional building outline and OpenStreetMap reference). 409 `STORE_EXISTS` if the same store (name and pin) is already there.',
    access: [Role.PROJECT_MANAGER],
    body: createStoreBody,
    response: storeResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createStore(user, body)),
);
