import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createSupply, listSupplies } from '@/lib/logistics/supplies';
import { createSupplyBody, suppliesResponse, supplyResponse } from '@/lib/logistics/supply-schemas';

export const GET = route(
  {
    summary: "The brand's consumables, their stock in each place and their recent moves",
    description: 'Retired products too (last). The moves (90 days) are what the stock-out forecast is made from, on the phone.',
    access: [Role.COMPANY],
    response: suppliesResponse,
  },
  async ({ user }) => listSupplies(user),
);

export const POST = route(
  { summary: 'Add a consumable (product, sample, flyer, goodie)', description: '409 EAN_TAKEN when another product has the same barcode.', access: [Role.COMPANY], body: createSupplyBody, response: supplyResponse, status: 201 },
  async ({ user, body }) => created(await createSupply(user, body)),
);
