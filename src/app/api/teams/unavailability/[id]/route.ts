import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myUnavailabilityResponse } from '@/lib/teams/schemas';
import { removeUnavailability } from '@/lib/teams/unavailability';
import { idParams } from '@/lib/users/schemas';

export const DELETE = route(
  {
    summary: "Take back days I can't work",
    description: "The calling Sales Promoter removes one of their periods; managers can add them on those days again. 404 for anyone else's.",
    access: [Role.SALES_PROMOTER],
    params: idParams,
    response: myUnavailabilityResponse,
  },
  async ({ user, params }) => removeUnavailability(user, params.id),
);
