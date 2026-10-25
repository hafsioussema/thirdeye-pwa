import { Role } from '@/lib/auth/roles';
import { campaignResponse } from '@/lib/campaigns/schemas';
import { archiveCampaign } from '@/lib/campaigns/service';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Archive a campaign',
    description: 'Archived campaigns are read-only. 409 `CAMPAIGN_ARCHIVED` if it already is.',
    access: [Role.COMPANY],
    params: idParams,
    response: campaignResponse,
  },
  async ({ user, params }) => archiveCampaign(user, params.id),
);
