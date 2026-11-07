import { Role } from '@/lib/auth/roles';
import { createStoreBody, storeResponse as catalogStoreResponse } from '@/lib/stores/schemas';
import { createStore } from '@/lib/stores/service';
import { z } from 'zod';
import { created, route } from '@/lib/http/route';
import { storeResponse } from '@/lib/spaces/schemas';
import { listStores } from '@/lib/spaces/service';

const listStoresQuery = z.strictObject({
  city: z.string().max(100).optional(),
});

export const GET = route(
  {
    summary: 'List active stores / hypermarkets',
    description: 'Returns all registered stores with optional city filtering.',
    access: 'public',
    query: listStoresQuery,
    response: z.array(storeResponse),
  },
  async ({ query }) => listStores(query),
);

export const POST = route(
  {
    summary: 'Add a real store to the catalog',
    description: 'A store found on the map (name, pin, optional building outline and OpenStreetMap reference). 409 `STORE_EXISTS` if the same place is already there under any name (pin inside its building, or within 30 m); `details.store` gives its `key` and `name`.',
    access: [Role.PROJECT_MANAGER],
    body: createStoreBody,
    response: catalogStoreResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createStore(user, body)),
);
