import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { linkResponse } from '@/lib/logistics/delivery-schemas';
import { driverLink } from '@/lib/logistics/tours';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  { summary: "A new link for the run's driver (no account)", description: 'The previous link stops working. Valid until the day after the run.', access: [Role.COMPANY], params: idParams, response: linkResponse },
  async ({ user, params }) => driverLink(user, params.id),
);
