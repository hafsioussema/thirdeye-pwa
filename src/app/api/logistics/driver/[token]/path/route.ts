import { route } from '@/lib/http/route';
import { driverPathResponse, pathQuery, tokenParams } from '@/lib/logistics/delivery-schemas';
import { driverPath } from '@/lib/logistics/tours';

export const GET = route(
  {
    summary: 'The way to the next stop, along the roads, for the driver (link, no account)',
    description: 'From lat/lng (the phone), else the last position, else the depot. Turn-by-turn steps when the road router answers; a straight line otherwise.',
    access: 'public',
    limit: { name: 'logistics-path', max: 30, windowSec: 60 },
    params: tokenParams,
    query: pathQuery,
    response: driverPathResponse,
  },
  async ({ params, query }) => driverPath(params.token, query.lat !== undefined && query.lng !== undefined ? { lat: query.lat, lng: query.lng } : undefined),
);
