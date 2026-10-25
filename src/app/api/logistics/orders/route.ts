import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { createOrderBody, listOrdersQuery, orderResponse } from '@/lib/logistics/delivery-schemas';
import { createOrder, listOrders } from '@/lib/logistics/orders';
import { z } from 'zod';

export const GET = route(
  { summary: "The caller's equipment orders", description: 'By first day on site; at most 200.', access: [Role.COMPANY], query: listOrdersQuery, response: z.array(orderResponse) },
  async ({ user, query }) => listOrders(user, query),
);

export const POST = route(
  { summary: 'Order equipment for a site and a period', description: 'Quantities per category; the pieces are chosen later by scanning them in the depot. Starts as a draft.', access: [Role.COMPANY], body: createOrderBody, response: orderResponse, status: 201 },
  async ({ user, body }) => Response.json(await createOrder(user, body), { status: 201 }),
);
