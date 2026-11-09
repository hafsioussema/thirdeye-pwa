import { Role } from '@/lib/auth/roles';
import { suggestCampaigns } from '@/lib/campaigns/ideas';
import { ideasResponse } from '@/lib/campaigns/ideas-schema';
import { ideasBody } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'AI campaign ideas for an objective, a mission type and a budget (Gemini, French)',
    description:
      'Up to 3 ways to run the given mission type for the given objective, written by a Gemini model from the objective, type, budget, duration, the brand\'s own equipment (logistics module) and the number of promoters (no personal data). ' +
      'Every idea keeps the type asked for, only uses equipment the brand has in working order (never more pieces than it has) and no more promoters than exist. ' +
      'Costs are recomputed by the app (stands not included) and ideas over the budget are dropped. Limited to 10 per minute. 503 `AI_DISABLED` without GEMINI_API_KEY, 502 `AI_FAILED` if the model fails.',
    access: [Role.COMPANY],
    limit: { name: 'campaign-ideas', max: 10, windowSec: 60 },
    body: ideasBody,
    response: ideasResponse,
  },
  async ({ user, body }) => suggestCampaigns(user, body),
);
