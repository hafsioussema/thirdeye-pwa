import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { listInvoices } from '@/lib/campaigns/invoices';
import { invoiceResponse } from '@/lib/campaigns/schemas';
import { findOwn } from '@/lib/campaigns/service';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: "A campaign's invoices",
    description: 'One per contract signed by both parties, soonest due first, with payments and the derived status (unpaid, partial, paid, overdue).',
    access: [Role.COMPANY],
    params: idParams,
    response: z.array(invoiceResponse),
  },
  async ({ user, params }) => {
    await findOwn(user, params.id); // 404 for anything that isn't the caller's
    return listInvoices(user, 'all', params.id);
  },
);
