import { route } from '@/lib/http/route';
import { driverTourResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { driverStart } from '@/lib/logistics/tours';

export const POST = route(
  { summary: 'The driver leaves the depot', description: 'Every picked piece goes in transit to its site.', access: 'public', limit: { name: 'logistics-driver', max: 120, windowSec: 60 }, params: tokenParams, response: driverTourResponse },
  async ({ params }) => driverStart(params.token),
);
