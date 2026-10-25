import { Role } from '@/lib/auth/roles';
import { standDetailResponse, standParams } from '@/lib/campaigns/schemas';
import { standForCampaign } from '@/lib/campaigns/spaces';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'One stand, seen from a campaign',
    description: "The stand's details, whether it allows the campaign's type, whether it is free on the remaining period and the price estimate.",
    access: [Role.COMPANY],
    params: standParams,
    response: standDetailResponse,
  },
  async ({ user, params }) => standForCampaign(user, params.id, params.standId),
);
