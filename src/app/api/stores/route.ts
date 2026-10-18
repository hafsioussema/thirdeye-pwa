import { z } from 'zod';
import { route } from '@/lib/http/route';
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
