import { Role } from '@/lib/auth/roles';
import { route, noContent } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { updateAllocationSchema, allocationResponse } from '@/lib/finance/schemas';
import { getAllocation, updateAllocation, deleteAllocation } from '@/lib/finance/service';

export const GET = route(
  {
    summary: 'Get budget allocation details',
    description: 'Returns allocation figures including allocated, spent, remaining and consumption percentage.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    params: idParams,
    response: allocationResponse,
  },
  async ({ user, params }) => getAllocation(user, params.id),
);

export const PUT = route(
  {
    summary: 'Update budget allocation',
    description: 'Updates envelope amount, target region/team, dates or alert thresholds.',
    access: [Role.COMPANY, Role.ADMIN],
    params: idParams,
    body: updateAllocationSchema,
    response: allocationResponse,
  },
  async ({ user, params, body }) => updateAllocation(user, params.id, body),
);

export const DELETE = route(
  {
    summary: 'Delete budget allocation',
    description: 'Deletes an allocation if it has no recorded transactions.',
    access: [Role.COMPANY, Role.ADMIN],
    params: idParams,
  },
  async ({ user, params }) => {
    await deleteAllocation(user, params.id);
    return noContent();
  },
);
