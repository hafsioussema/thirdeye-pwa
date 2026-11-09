import { Role } from '@/lib/auth/roles';
import { changeIncentiveStatus } from '@/lib/engagement/incentives';
import { idParams, incentiveActionBody } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Activate, suspend or archive an offer',
    description: 'Suspended: no new coupon and no redemption until reactivated. Archived: no new coupon, issued coupons stay redeemable until they expire.',
    access: [Role.COMPANY],
    params: idParams,
    body: incentiveActionBody,
  },
  async ({ user, params, body }) => changeIncentiveStatus(user, params.id, body.action),
);
