import { Role } from '@/lib/auth/roles';
import { simulatePayment } from '@/lib/campaigns/online-payment';
import { checkoutParams, simulatePaymentBody, simulatePaymentResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Simulate an online payment (test mode)',
    description:
      'Only with PSP_MODE=mock, never in production (404 otherwise): answers the simulated payment page with `completed` or `failed`, then the brand goes back to `returnUrl` where the payment is recorded like a real one. 409 `CHECKOUT_EXPIRED` or `CHECKOUT_CLOSED`.',
    access: [Role.COMPANY],
    limit: { name: 'psp-simulate', max: 20, windowSec: 60 },
    params: checkoutParams,
    body: simulatePaymentBody,
    response: simulatePaymentResponse,
  },
  async ({ user, params, body }) => simulatePayment(user, params.checkoutId, body.result),
);
