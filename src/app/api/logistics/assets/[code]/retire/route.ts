import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { retireAsset } from '@/lib/logistics/assets';
import { assetResponse, codeParams, retireBody } from '@/lib/logistics/schemas';

export const POST = route(
  {
    summary: 'Retire a piece from the fleet',
    description: 'For good (sold, scrapped, lost): it leaves its place, its passport stays, it can no longer be moved. 409 `ALREADY_RETIRED`.',
    access: [Role.COMPANY],
    params: codeParams,
    body: retireBody,
    response: assetResponse,
  },
  async ({ user, params, body }) => retireAsset(user, params.code, body),
);
