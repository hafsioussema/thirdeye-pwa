import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { updateRepair } from '@/lib/logistics/repairs';
import { repairResponse, updateRepairBody } from '@/lib/logistics/schemas';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Update a repair file: repairer, cost, note, or its next step',
    description: 'send: the piece goes to maintenance. done: good condition, back to `depotId`, file closed. scrap: the piece is retired, file closed.',
    access: [Role.COMPANY],
    params: idParams,
    body: updateRepairBody,
    response: repairResponse,
  },
  async ({ user, params, body }) => updateRepair(user, params.id, body),
);
