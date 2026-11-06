import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getSnapshot } from '@/lib/logistics/assets';
import { fullSnapshotResponse } from '@/lib/logistics/delivery-schemas';
import { listOrders } from '@/lib/logistics/orders';
import { listRepairs } from '@/lib/logistics/repairs';
import { listSupplies } from '@/lib/logistics/supplies';
import { listTours } from '@/lib/logistics/tours';

export const GET = route(
  {
    summary: 'Everything the logistics pages show, for working offline',
    description: "Pieces (retired too), places (archived too), each piece's history, the orders, the runs, the repairs and the consumables. The app keeps it on the phone and removes it at logout.",
    access: [Role.COMPANY],
    response: fullSnapshotResponse,
  },
  async ({ user }) => {
    const [copy, orders, tours, repairs, supplies] = await Promise.all([getSnapshot(user), listOrders(user), listTours(user), listRepairs(user), listSupplies(user)]);
    return { ...copy, orders, tours, repairs, supplies: supplies.supplies, supplyMoves: supplies.moves };
  },
);
