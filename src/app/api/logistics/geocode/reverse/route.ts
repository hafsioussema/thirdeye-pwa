import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { reverseGeocode } from '@/lib/logistics/geocode';
import { addressResponse, reverseQuery } from '@/lib/logistics/schemas';

export const GET = route(
  {
    summary: 'The address under a pin',
    description: 'OpenStreetMap (Nominatim). `null` where there is no address. 502 `GEOCODE_UNAVAILABLE` if the service is down.',
    access: [Role.COMPANY],
    limit: { name: 'logistics-geocode', max: 20, windowSec: 60 },
    query: reverseQuery,
    response: addressResponse.nullable(),
  },
  async ({ query }) => reverseGeocode(query.lat, query.lng),
);
