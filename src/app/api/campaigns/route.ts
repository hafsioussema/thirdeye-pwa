import { Role } from '@/lib/auth/roles';
import { campaignListResponse, createCampaignBody, createCampaignResponse, listCampaignsQuery } from '@/lib/campaigns/schemas';
import { listCampaigns } from '@/lib/campaigns/service';
import { createCampaignWithStands } from '@/lib/campaigns/spaces';
import { created, route } from '@/lib/http/route';

export const GET = route(
  {
    summary: "List the caller's campaigns",
    description: 'Newest start first. Filter by computed status, type, or a search on name and client.',
    access: [Role.COMPANY],
    query: listCampaignsQuery,
    response: campaignListResponse,
  },
  async ({ user, query }) => listCampaigns(user, query),
);

export const POST = route(
  {
    summary: 'Create a campaign',
    description:
      'The budget is in TND (up to 3 decimals). The campaign starts today or later and is created as a draft, or launched with `launch`. ' +
      'Logistics items are priced from the catalogue (400 for an unknown one). Each stand in `stands` is then requested from the marketplace; ' +
      'those that fail come back in `failedStands` with the reason, the campaign is kept.',
    access: [Role.COMPANY],
    body: createCampaignBody,
    response: createCampaignResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createCampaignWithStands(user, body)),
);
