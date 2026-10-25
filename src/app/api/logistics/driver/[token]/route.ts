import { route } from '@/lib/http/route';
import { driverTourResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { driverView } from '@/lib/logistics/tours';

export const GET = route(
  {
    summary: 'A delivery run, for its driver (link, no account)',
    description: 'The link is the only authority and opens this run only. 404 for a bad or replaced link, 410 once out of date.',
    access: 'public',
    limit: { name: 'logistics-driver', max: 120, windowSec: 60 },
    params: tokenParams,
    response: driverTourResponse,
  },
  async ({ params }) => driverView(params.token),
);
