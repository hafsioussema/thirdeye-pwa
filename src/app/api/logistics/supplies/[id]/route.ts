import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { updateSupply } from '@/lib/logistics/supplies';
import { supplyResponse, updateSupplyBody } from '@/lib/logistics/supply-schemas';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  { summary: 'Edit or retire a consumable', description: "409 EAN_TAKEN when another product has the same barcode; 404 for anything that is not the caller's.", access: [Role.COMPANY], params: idParams, body: updateSupplyBody, response: supplyResponse },
  async ({ user, params, body }) => updateSupply(user, params.id, body),
);
