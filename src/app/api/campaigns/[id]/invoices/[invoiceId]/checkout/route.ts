import { Role } from '@/lib/auth/roles';
import { startOnlinePayment } from '@/lib/campaigns/online-payment';
import { checkoutStartResponse, invoiceParams } from '@/lib/campaigns/schemas';
import { env } from '@/lib/env';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Pay an invoice online (Konnect)',
    description:
      'Starts the online payment of what is left on the invoice and returns the Konnect payment page to send the brand to. Calling it again returns the same page while it is valid. 409 `INVOICE_SETTLED` when nothing is left, 503 `PSP_DISABLED` without KONNECT_API_KEY and KONNECT_WALLET_ID, 502 `PSP_FAILED` if Konnect fails. Limited to 10 per minute.',
    access: [Role.COMPANY],
    limit: { name: 'psp-checkout', max: 10, windowSec: 60 },
    params: invoiceParams,
    response: checkoutStartResponse,
  },
  async ({ req, user, params }) => startOnlinePayment(user, params.id, params.invoiceId, env().appOrigin ?? req.nextUrl.origin),
);
