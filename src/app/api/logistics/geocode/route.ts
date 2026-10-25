import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { searchAddress } from '@/lib/logistics/geocode';
import { addressResponse, geocodeQuery } from '@/lib/logistics/schemas';

export const GET = route(
  {
    summary: 'Search an address for a place',
    description: 'OpenStreetMap (Nominatim), nearest first. Call it when the person submits a search, not on each keystroke. 502 `GEOCODE_UNAVAILABLE` if the service is down.',
    access: [Role.COMPANY],
    limit: { name: 'logistics-geocode', max: 20, windowSec: 60 },
    query: geocodeQuery,
    response: z.array(addressResponse),
  },
  async ({ query }) => searchAddress(query),
);
