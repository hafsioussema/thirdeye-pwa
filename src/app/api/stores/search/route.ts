import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { placeResponse, searchStoresQuery } from '@/lib/stores/schemas';
import { searchStores } from '@/lib/stores/service';

export const GET = route(
  {
    summary: 'Search real stores on the map',
    description:
      'Places matching a name from OpenStreetMap (Nominatim), shops and markets first, with the building outline when known; `lat`/`lng` favour what is near. 502 `SEARCH_UNAVAILABLE` if the search service does not answer. Results are © OpenStreetMap contributors (ODbL).',
    access: [Role.PROJECT_MANAGER],
    limit: { name: 'store-search', max: 20, windowSec: 60 },
    query: searchStoresQuery,
    response: z.array(placeResponse),
  },
  async ({ query }) => searchStores(query),
);
