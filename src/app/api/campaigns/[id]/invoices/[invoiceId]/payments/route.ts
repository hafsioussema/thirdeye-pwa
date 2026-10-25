import { Role } from '@/lib/auth/roles';
import { recordPayment } from '@/lib/campaigns/invoices';
import { invoiceParams, invoiceResponse, recordPaymentBody } from '@/lib/campaigns/schemas';
import { created, route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Record a payment against an invoice',
    description:
      'Amount in TND, day (today or earlier), method and an optional reference. Never more than what is left to pay (400 `PAYMENT_TOO_HIGH`); 409 `INVOICE_CHANGED` if another payment was recorded meanwhile. Returns the invoice.',
    access: [Role.COMPANY],
    params: invoiceParams,
    body: recordPaymentBody,
    response: invoiceResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await recordPayment(user, params.id, params.invoiceId, body)),
);
