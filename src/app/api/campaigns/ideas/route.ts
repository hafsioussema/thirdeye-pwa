import { Role } from '@/lib/auth/roles';
import { suggestCampaigns } from '@/lib/campaigns/ideas';
import { ideasResponse } from '@/lib/campaigns/ideas-schema';
import { ideasBody } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'AI campaign ideas for an objective and a budget (Groq, French)',
    description:
      'Up to 3 ideas (type, promoters, logistics from the catalogue), written by a Groq model from the objective, budget, duration and catalogues only (no personal data). ' +
      'Costs are recomputed by the app (stands not included) and ideas over the budget are dropped. Limited to 10 per minute. 503 `AI_DISABLED` without GROQ_API_KEY, 502 `AI_FAILED` if the model fails.',
    access: [Role.COMPANY],
    limit: { name: 'campaign-ideas', max: 10, windowSec: 60 },
    body: ideasBody,
    response: ideasResponse,
  },
  async ({ user, body }) => suggestCampaigns(user, body),
);
