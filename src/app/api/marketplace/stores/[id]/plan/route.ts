import { route } from '@/lib/http/route';
import { idParams, storePublicPlanResponse } from '@/lib/spaces/schemas';
import { getStorePublicPlan } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'Get public store 3D floor plan and active spaces',
    description: 'Returns the public architectural 3D floor plan and active promotional stands of a store for brands.',
    access: 'any',
    params: idParams,
    response: storePublicPlanResponse,
  },
  async ({ params }) => getStorePublicPlan(params.id),
);
