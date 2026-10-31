import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createReturnBody, orderResponse } from '@/lib/logistics/delivery-schemas';
import { createReturn } from '@/lib/logistics/orders';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Bring a delivered order back',
    description: 'A return with the pieces still on site and not already on a return (or only `codes`), ready for a return run.',
    access: [Role.COMPANY],
    params: idParams,
    body: createReturnBody,
    response: orderResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await createReturn(user, params.id, body)),
);
