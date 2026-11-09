import { Role } from '@/lib/auth/roles';
import { disputePaymentReceipt } from '@/lib/campaigns/invoices';
import { disputePaymentBody, invoiceResponse, paymentParams } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Hypermarket disputes a payment declaration',
    description: 'Marks the payment as disputed with a reason and puts the invoice in disputed state.',
    access: [Role.HYPERMARKET, Role.ADMIN],
    params: paymentParams,
    body: disputePaymentBody,
    response: invoiceResponse,
  },
  async ({ user, params, body }) => disputePaymentReceipt(user, params.id, params.invoiceId, params.paymentId, body.reason),
);
