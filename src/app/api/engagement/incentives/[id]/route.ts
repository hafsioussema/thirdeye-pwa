import { Role } from '@/lib/auth/roles';
import { deleteIncentive, incentiveDetail, updateIncentive } from '@/lib/engagement/incentives';
import { idParams, incentivePatch } from '@/lib/engagement/schemas';
import { noContent, route } from '@/lib/http/route';

export const GET = route({ summary: 'Inspect one incentive offer', access: [Role.COMPANY], params: idParams }, async ({ user, params }) => incentiveDetail(user, params.id));

export const PATCH = route(
  {
    summary: 'Edit an incentive offer',
    description: 'Coupons freeze the terms at issuance, so an edit never changes an issued coupon. Once coupons exist the discount and the coupon lifetime are locked and the quantity cannot go below what was issued.',
    access: [Role.COMPANY],
    params: idParams,
    body: incentivePatch,
  },
  async ({ user, params, body }) => updateIncentive(user, params.id, body),
);

export const DELETE = route(
  { summary: 'Delete an unused draft offer', access: [Role.COMPANY], params: idParams, status: 204 },
  async ({ user, params }) => {
    await deleteIncentive(user, params.id);
    return noContent();
  },
);
