import { Role } from '@/lib/auth/roles';
import { campaignListResponse, campaignResponse, createCampaignBody, listCampaignsQuery } from '@/lib/campaigns/schemas';
import { createCampaign, listCampaigns } from '@/lib/campaigns/service';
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
    summary: 'Create a campaign (draft)',
    description: 'The budget is in TND (up to 3 decimals). The campaign starts today or later and is created as a draft.',
    access: [Role.COMPANY],
    body: createCampaignBody,
    response: campaignResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createCampaign(user, body)),
);
