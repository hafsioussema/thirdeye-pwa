import { Role } from '@/lib/auth/roles';
import { campaignStandsResponse, standQuery } from '@/lib/campaigns/schemas';
import { standsForCampaign } from '@/lib/campaigns/spaces';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'Search stands for a campaign',
    description: "Stands that allow the campaign's type and are free on its remaining period, with a price estimate for that period. `sample` is true while the marketplace is sample data.",
    access: [Role.COMPANY],
    params: idParams,
    query: standQuery,
    response: campaignStandsResponse,
  },
  async ({ user, params, query }) => standsForCampaign(user, params.id, query),
);
