import { Role } from '@/lib/auth/roles';
import { confirmPaymentReceipt } from '@/lib/campaigns/invoices';
import { invoiceResponse, paymentParams } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Hypermarket confirms payment reception',
    description: 'Marks the payment as confirmed. If total confirmed reaches invoice amount, invoice becomes paid.',
    access: [Role.HYPERMARKET, Role.ADMIN],
    params: paymentParams,
    response: invoiceResponse,
  },
  async ({ user, params }) => confirmPaymentReceipt(user, params.id, params.invoiceId, params.paymentId),
);
