import { Role } from '@/lib/auth/roles';
import { deletePayment } from '@/lib/campaigns/invoices';
import { invoiceResponse, paymentParams } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const DELETE = route(
  {
    summary: 'Remove a payment recorded by mistake',
    description: 'Returns the invoice with its status recomputed.',
    access: [Role.COMPANY],
    params: paymentParams,
    response: invoiceResponse,
  },
  async ({ user, params }) => deletePayment(user, params.id, params.invoiceId, params.paymentId),
);
