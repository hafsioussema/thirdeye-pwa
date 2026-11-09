import { Role } from '@/lib/auth/roles';
import { createIncentive, listIncentives } from '@/lib/engagement/incentives';
import { incentiveBody, listIncentivesQuery } from '@/lib/engagement/schemas';
import { created, route } from '@/lib/http/route';

export const GET = route(
  { summary: "List the brand's incentive offers", description: 'With issued, redeemed and remaining coupons (counted from the coupons themselves).', access: [Role.COMPANY], query: listIncentivesQuery },
  async ({ user, query }) => listIncentives(user, query),
);

export const POST = route(
  {
    summary: 'Create an incentive offer (draft)',
    description: 'A fixed discount in TND (up to 3 decimals), valid between two days, with a maximum number of coupons. This is the RULE; coupons and redemptions are separate records.',
    access: [Role.COMPANY],
    body: incentiveBody,
    status: 201,
  },
  async ({ user, body }) => created(await createIncentive(user, body)),
);
