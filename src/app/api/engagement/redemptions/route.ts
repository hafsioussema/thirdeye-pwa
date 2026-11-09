import { Role } from '@/lib/auth/roles';
import { redeemCoupon } from '@/lib/engagement/redemption';
import { redeemBody } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Redeem a coupon (explicit confirmation)',
    description:
      'One conditional update: of any number of simultaneous attempts exactly one succeeds. The same `idempotencyKey` from the same person returns the same success (`replay: true`). ' +
      'This records a coupon redemption, not a verified sale. 409: ALREADY_REDEEMED, EXPIRED, OFFER_SUSPENDED.',
    access: [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET],
    body: redeemBody,
    limit: { name: 'engagement-redeem', max: 60, windowSec: 60 },
  },
  async ({ user, body }) => redeemCoupon(user, body.code, body.idempotencyKey),
);
