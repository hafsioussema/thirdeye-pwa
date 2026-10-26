import { couponByCode, couponPublicView } from '@/lib/engagement/participation';
import { codeParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Public: the status page of a coupon',
    description: 'Opened with the coupon code. Shows the frozen terms and whether it is valid, redeemed, expired or its offer suspended. Never consumes the coupon.',
    access: 'public',
    params: codeParams,
    limit: { name: 'engagement-coupon-read', max: 30, windowSec: 60 },
  },
  async ({ params }) => couponPublicView(await couponByCode(params.code)),
);
