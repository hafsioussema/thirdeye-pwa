import { Role } from '@/lib/auth/roles';
import { campaignResponse } from '@/lib/campaigns/schemas';
import { launchCampaign } from '@/lib/campaigns/service';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Launch a draft campaign',
    description: 'Only a draft whose last day has not passed can be launched (409 `CAMPAIGN_NOT_LAUNCHABLE`).',
    access: [Role.COMPANY],
    params: idParams,
    response: campaignResponse,
  },
  async ({ user, params }) => launchCampaign(user, params.id),
);
