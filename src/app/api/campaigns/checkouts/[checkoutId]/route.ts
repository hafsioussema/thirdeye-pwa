import { Role } from '@/lib/auth/roles';
import { checkoutStatus } from '@/lib/campaigns/online-payment';
import { checkoutParams, checkoutStatusResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Check an online payment',
    description:
      'Asks Konnect where the payment stands (the return URL is never trusted) and, once completed, adds it to the invoice as a confirmed payment. `open` = not paid yet, `expired` = the payment page closed unpaid. A POST because it may record the payment. Limited to 30 per minute.',
    access: [Role.COMPANY],
    limit: { name: 'psp-status', max: 30, windowSec: 60 },
    params: checkoutParams,
    response: checkoutStatusResponse,
  },
  async ({ user, params }) => checkoutStatus(user, params.checkoutId),
);
