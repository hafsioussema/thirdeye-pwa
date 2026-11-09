import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { addStock } from '@/lib/logistics/supplies';
import { stockBody, supplyResponse } from '@/lib/logistics/supply-schemas';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Stock a consumable in a depot, or count it in a place',
    description: 'in: adds the quantity to a depot. count: the quantity is what is there now (the difference is saved). Sent again with the same batchId, nothing changes.',
    access: [Role.COMPANY],
    params: idParams,
    body: stockBody,
    response: supplyResponse,
  },
  async ({ user, params, body }) => addStock(user, params.id, body),
);
