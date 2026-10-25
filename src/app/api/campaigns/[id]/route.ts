import { Role } from '@/lib/auth/roles';
import { campaignResponse, updateCampaignBody } from '@/lib/campaigns/schemas';
import { deleteCampaign, getCampaign, updateCampaign } from '@/lib/campaigns/service';
import { noContent, route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'Get one of the caller\'s campaigns',
    description: "404 for anything that is not the caller's.",
    access: [Role.COMPANY],
    params: idParams,
    response: campaignResponse,
  },
  async ({ user, params }) => getCampaign(user, params.id),
);

export const PATCH = route(
  {
    summary: 'Edit a campaign',
    description: 'Any subset of the fields; `allocations: null` clears the split. Archived or finished campaigns are read-only (409 `CAMPAIGN_LOCKED`).',
    access: [Role.COMPANY],
    params: idParams,
    body: updateCampaignBody,
    response: campaignResponse,
  },
  async ({ user, params, body }) => updateCampaign(user, params.id, body),
);

export const DELETE = route(
  {
    summary: 'Delete a draft campaign',
    description: 'Only drafts can be deleted (409 `CAMPAIGN_NOT_DRAFT`); archive a launched campaign instead.',
    access: [Role.COMPANY],
    params: idParams,
    status: 204,
  },
  async ({ user, params }) => {
    await deleteCampaign(user, params.id);
    return noContent();
  },
);
