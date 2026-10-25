import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { orderResponse, updateOrderBody } from '@/lib/logistics/delivery-schemas';
import { getOrder, updateOrder } from '@/lib/logistics/orders';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  { summary: 'One equipment order', access: [Role.COMPANY], params: idParams, response: orderResponse },
  async ({ user, params }) => getOrder(user, params.id),
);

export const PATCH = route(
  { summary: 'Change, confirm or cancel an order', description: 'Editable until it leaves the depot. Cancelling frees its picked pieces.', access: [Role.COMPANY], params: idParams, body: updateOrderBody, response: orderResponse },
  async ({ user, params, body }) => updateOrder(user, params.id, body),
);
