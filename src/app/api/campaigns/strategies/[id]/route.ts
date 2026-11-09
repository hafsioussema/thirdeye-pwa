import { Role } from '@/lib/auth/roles';
import { deleteStrategy, getStrategy } from '@/lib/campaigns/strategy';
import { strategyResponse } from '@/lib/campaigns/strategy-schema';
import { noContent, route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'One AI strategy with its plans',
    description: '404 for anything that is not the caller\'s.',
    access: [Role.COMPANY],
    params: idParams,
    response: strategyResponse,
  },
  async ({ user, params }) => getStrategy(user, params.id),
);

export const DELETE = route(
  {
    summary: 'Remove an AI strategy',
    description: 'Campaigns already created from it stay as they are. 404 for anything that is not the caller\'s.',
    access: [Role.COMPANY],
    params: idParams,
    status: 204,
  },
  async ({ user, params }) => {
    await deleteStrategy(user, params.id);
    return noContent();
  },
);
