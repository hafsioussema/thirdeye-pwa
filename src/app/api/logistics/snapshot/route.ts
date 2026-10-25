import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getSnapshot } from '@/lib/logistics/assets';
import { fullSnapshotResponse } from '@/lib/logistics/delivery-schemas';
import { listOrders } from '@/lib/logistics/orders';
import { listTours } from '@/lib/logistics/tours';

export const GET = route(
  {
    summary: 'Everything the logistics pages show, for working offline',
    description: "Pieces (retired too), places (archived too), each piece's history, the orders and the runs. The app keeps it on the phone and removes it at logout.",
    access: [Role.COMPANY],
    response: fullSnapshotResponse,
  },
  async ({ user }) => {
    const [copy, orders, tours] = await Promise.all([getSnapshot(user), listOrders(user), listTours(user)]);
    return { ...copy, orders, tours };
  },
);
