import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { pickBody, pickResponse } from '@/lib/logistics/delivery-schemas';
import { pickAssets } from '@/lib/logistics/orders';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Pick pieces for an order by scanning them',
    description: "Each piece must be in the order's depot, free and of a category still needed; refusals come back with their reason. `remove` puts pieces back. The same batchId is applied once.",
    access: [Role.COMPANY],
    params: idParams,
    body: pickBody,
    response: pickResponse,
  },
  async ({ user, params, body }) => pickAssets(user, params.id, body),
);
