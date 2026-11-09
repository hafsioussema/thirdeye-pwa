import { route } from '@/lib/http/route';
import { loadResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { driverLoad } from '@/lib/logistics/tours';

export const GET = route(
  {
    summary: 'What goes in the van, for the load plan (driver link, no account)',
    description: 'The van\'s load space and each piece with its stop and size; the phone works out where each one goes.',
    access: 'public',
    limit: { name: 'logistics-load', max: 30, windowSec: 60 },
    params: tokenParams,
    response: loadResponse,
  },
  async ({ params }) => driverLoad(params.token),
);
