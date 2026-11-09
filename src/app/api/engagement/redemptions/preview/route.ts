import { Role } from '@/lib/auth/roles';
import { previewRedemption } from '@/lib/engagement/redemption';
import { previewBody } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Preview a coupon before redeeming it',
    description: 'Never changes anything. Only the brand that owns the coupon, or a user with a `redeem` grant on its session, can see it; anyone else gets 404. (POST so the code stays out of URLs and logs.)',
    access: [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET],
    body: previewBody,
    limit: { name: 'engagement-redeem-preview', max: 60, windowSec: 60 },
  },
  async ({ user, body }) => previewRedemption(user, body.code),
);
