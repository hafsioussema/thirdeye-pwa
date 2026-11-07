import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { orderResponse, prepareSuppliesBody } from '@/lib/logistics/delivery-schemas';
import { prepareSupplies } from '@/lib/logistics/orders';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Set aside consumables for an order (lot 5)',
    description: 'How many of each product are ready in the depot now. The order is ready once every piece is picked and every product set aside. They leave the depot\'s stock when the run starts.',
    access: [Role.COMPANY],
    params: idParams,
    body: prepareSuppliesBody,
    response: orderResponse,
  },
  async ({ user, params, body }) => prepareSupplies(user, params.id, body),
);
