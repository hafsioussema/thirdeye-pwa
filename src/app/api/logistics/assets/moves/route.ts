import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { moveAssets } from '@/lib/logistics/assets';
import { moveAssetsBody, movesResponse } from '@/lib/logistics/schemas';

export const POST = route(
  {
    summary: 'Move scanned equipment',
    description:
      'Every listed piece goes to the same destination (`depot` and `site` need a place of that kind). Codes that are not the caller\'s come back in `notFound`.',
    access: [Role.COMPANY],
    body: moveAssetsBody,
    response: movesResponse,
  },
  async ({ user, body }) => moveAssets(user, body),
);
