import { route } from '@/lib/http/route';
import { driverStopParams, driverTourResponse } from '@/lib/logistics/delivery-schemas';
import { driverArrived } from '@/lib/logistics/tours';

export const POST = route(
  { summary: 'The driver is at a stop', access: 'public', limit: { name: 'logistics-driver', max: 120, windowSec: 60 }, params: driverStopParams, response: driverTourResponse },
  async ({ params }) => driverArrived(params.token, params.orderId),
);
