import { Role } from '@/lib/auth/roles';
import { computeAnalytics } from '@/lib/engagement/analytics';
import { analyticsQuery } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Engagement metrics for the brand',
    description:
      'Computed on the server from stored rows, with the counts behind every rate. A rate with a zero denominator is `null` (not available). Without `from`/`to` the figures are current totals; with a period, responses use `submittedAt`, coupons issued `issuedAt` and redemptions `redeemedAt`. ' +
      'Redemption rate = coupons redeemed / coupons issued, among those issued in the period. Coupon redemptions are not sales.',
    access: [Role.COMPANY],
    query: analyticsQuery,
  },
  async ({ user, query }) => computeAnalytics(user, { campaignId: query.campaignId, sessionIds: query.sessionIds?.split(','), from: query.from, to: query.to }),
);
