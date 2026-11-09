import { settleByRef } from '@/lib/campaigns/online-payment';
import { pspWebhookQuery } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Konnect payment webhook',
    description:
      'Called by Konnect when a payment changes, with `payment_ref`. The app asks Konnect for the real status before recording anything, so a forged call can do nothing. Unknown references are ignored. Limited to 60 per minute.',
    access: 'public',
    limit: { name: 'psp-webhook', max: 60, windowSec: 60 },
    query: pspWebhookQuery,
  },
  async ({ query }) => {
    await settleByRef(query.payment_ref);
    return { ok: true };
  },
);
