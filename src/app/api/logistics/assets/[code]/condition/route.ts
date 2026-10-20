import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { setCondition } from '@/lib/logistics/assets';
import { assetResponse, codeParams, conditionBody } from '@/lib/logistics/schemas';

export const POST = route(
  { summary: 'Report the condition of a piece', access: [Role.COMPANY], params: codeParams, body: conditionBody, response: assetResponse },
  async ({ user, params, body }) => setCondition(user, params.code, body),
);
