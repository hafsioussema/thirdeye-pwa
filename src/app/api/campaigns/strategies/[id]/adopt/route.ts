import { Role } from '@/lib/auth/roles';
import { adoptStrategyBody } from '@/lib/campaigns/schemas';
import { adoptStrategy } from '@/lib/campaigns/strategy';
import { adoptStrategyResponse } from '@/lib/campaigns/strategy-schema';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Create draft campaigns from chosen plans of an AI strategy',
    description:
      'Each chosen plan (by index) becomes a draft campaign with its name, type, dates, budget, promoters and budget split (promoters, stands), through the same checks as the campaign form. ' +
      'A plan becomes at most one campaign: one already adopted (`ALREADY_ADOPTED`), starting before today (`DATE_PASSED`) or unknown (`UNKNOWN_PLAN`) is skipped and listed. 404 for anything that is not the caller\'s.',
    access: [Role.COMPANY],
    limit: { name: 'campaign-strategy-adopt', max: 20, windowSec: 60 },
    params: idParams,
    body: adoptStrategyBody,
    response: adoptStrategyResponse,
  },
  async ({ user, params, body }) => adoptStrategy(user, params.id, body),
);
