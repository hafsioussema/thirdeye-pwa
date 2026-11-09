import { route } from '@/lib/http/route';
import { driverStopParams, driverTourResponse } from '@/lib/logistics/delivery-schemas';
import { driverLoaded } from '@/lib/logistics/tours';

export const POST = route(
  {
    summary: 'A return run: the pieces of this stop are in the van',
    description: 'They go "in transit" to the depot. Sent twice, it counts once.',
    access: 'public',
    limit: { name: 'logistics-driver', max: 120, windowSec: 60 },
    params: driverStopParams,
    response: driverTourResponse,
  },
  async ({ params }) => driverLoaded(params.token, params.orderId),
);
