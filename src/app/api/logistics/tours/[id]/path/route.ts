import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { tourPathResponse } from '@/lib/logistics/delivery-schemas';
import { tourPath } from '@/lib/logistics/tours';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  { summary: 'A run along the roads: the whole way, and what is left from the driver', access: [Role.COMPANY], params: idParams, response: tourPathResponse },
  async ({ user, params }) => tourPath(user, params.id),
);
