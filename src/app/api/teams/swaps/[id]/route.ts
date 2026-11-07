import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { swapResponse } from '@/lib/teams/schemas';
import { cancelSwap } from '@/lib/teams/swaps';
import { idParams } from '@/lib/users/schemas';

export const DELETE = route(
  {
    summary: 'Take back a day swap request',
    description: 'The calling Sales Promoter cancels a request they made, while the project manager has not decided (409 `ALREADY_DECIDED`). 404 for anyone else\'s.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    response: swapResponse,
  },
  async ({ user, params }) => cancelSwap(user, params.id),
);
