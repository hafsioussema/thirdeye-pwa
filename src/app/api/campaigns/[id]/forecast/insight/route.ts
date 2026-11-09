import { Role } from '@/lib/auth/roles';
import { explainBudget } from '@/lib/campaigns/insight';
import { insightResponse } from '@/lib/campaigns/insight-schema';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: "AI explanation of a campaign's budget (Gemini, French)",
    description:
      'Summary, risk level and up to 3 tips, written by a Gemini model from the numbers this app computed (no personal data is sent). Each call costs: limited to 10 per minute. 503 `AI_DISABLED` without GEMINI_API_KEY, 502 `AI_FAILED` if the model fails.',
    access: [Role.COMPANY],
    limit: { name: 'campaign-insight', max: 10, windowSec: 60 },
    params: idParams,
    response: insightResponse,
  },
  async ({ user, params }) => explainBudget(user, params.id),
);
