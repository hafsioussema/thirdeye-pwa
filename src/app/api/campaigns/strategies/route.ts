import { Role } from '@/lib/auth/roles';
import { strategyBody } from '@/lib/campaigns/schemas';
import { createStrategy, listStrategies } from '@/lib/campaigns/strategy';
import { strategyListResponse, strategyResponse } from '@/lib/campaigns/strategy-schema';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'AI marketing strategy and dated campaign plan for a budget, a target zone and a period (Gemini, French)',
    description:
      'A strategy (target, positioning, key messages, why the zone) and 3 to 6 dated campaigns in the chosen governorates, written by a Gemini model from: the marketplace stand prices in the zone, the brand\'s past campaigns (type, month, budget, spent), the promoters and equipment available, the Tunisian calendar (feasts, sales, seasons) and, unless `web` is false, a Google Search note. ' +
      'The app keeps only governorates of the zone and dates inside the period (never before today, at most 31 days), recomputes the costs (real stand prices when the zone has offers) and drops campaigns past the total budget. Saved: adopt its plans later. ' +
      'Limited to 5 per minute. 503 `AI_DISABLED` without GEMINI_API_KEY, 502 `AI_FAILED` if the model fails.',
    access: [Role.COMPANY],
    limit: { name: 'campaign-strategy', max: 5, windowSec: 60 },
    body: strategyBody,
    response: strategyResponse,
    status: 201,
  },
  async ({ user, body }) => createStrategy(user, body),
);

export const GET = route(
  {
    summary: "The brand's AI strategies, newest first (30 at most)",
    access: [Role.COMPANY],
    response: strategyListResponse,
  },
  async ({ user }) => listStrategies(user),
);
