import { Role } from '@/lib/auth/roles';
import { spaceParams, spaceResponse } from '@/lib/campaigns/schemas';
import { confirmSpacePrice } from '@/lib/campaigns/spaces';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Confirm accepted stand price',
    description: 'The brand confirms the price accepted by the hypermarket. This engages the "espaces" expense and generates the contract PDF for signing.',
    access: [Role.COMPANY],
    params: spaceParams,
    response: spaceResponse,
  },
  async ({ user, params }) => confirmSpacePrice(user, params.id, params.spaceId),
);
