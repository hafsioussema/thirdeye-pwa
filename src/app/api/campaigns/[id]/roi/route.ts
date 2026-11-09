import { Role } from '@/lib/auth/roles';
import { setUnitValue } from '@/lib/campaigns/roi';
import { unitValueBody, unitValueResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Set what one unit sold brings (ROI)',
    description:
      'TND brought by one unit sold: the margin on it, or its price to follow revenue. `null` clears it. Used with the units the promoters report to compute the campaign ROI. Allowed on archived campaigns too.',
    access: [Role.COMPANY],
    params: idParams,
    body: unitValueBody,
    response: unitValueResponse,
  },
  async ({ user, params, body }) => setUnitValue(user, params.id, body.unitValue),
);
