import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { openRepair } from '@/lib/logistics/repairs';
import { codeParams, openRepairBody, repairResponse } from '@/lib/logistics/schemas';

export const POST = route(
  { summary: 'Open a repair file for a piece', description: 'One open file per piece: 409 REPAIR_OPEN otherwise. It cannot be picked for an order until the file is closed.', access: [Role.COMPANY], params: codeParams, body: openRepairBody, response: repairResponse, status: 201 },
  async ({ user, params, body }) => created(await openRepair(user, params.code, body)),
);
