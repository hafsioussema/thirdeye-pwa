import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { floorPlanSchema } from '@/lib/spaces/floor-plan';
import { getStoreFloorPlan, updateStoreFloorPlan } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'Get store 3D floor plan',
    description: 'Returns the versioned architectural 3D floor plan for the authenticated hypermarket owner.',
    access: [Role.HYPERMARKET, Role.ADMIN],
    response: floorPlanSchema,
  },
  async ({ user }) => getStoreFloorPlan(user),
);

export const PUT = route(
  {
    summary: 'Update store 3D floor plan',
    description: 'Saves a customized or scanned versioned floor plan for the store.',
    access: [Role.HYPERMARKET, Role.ADMIN],
    body: floorPlanSchema,
    response: floorPlanSchema,
  },
  async ({ user, body }) => updateStoreFloorPlan(user, body),
);
