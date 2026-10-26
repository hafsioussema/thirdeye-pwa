import { Role } from '@/lib/auth/roles';
import { revokeGrant } from '@/lib/engagement/access';
import { grantParams } from '@/lib/engagement/schemas';
import { noContent, route } from '@/lib/http/route';

export const DELETE = route(
  { summary: 'Revoke a session grant', access: [Role.COMPANY], params: grantParams, status: 204 },
  async ({ user, params }) => {
    await revokeGrant(user, params.id, params.grantId);
    return noContent();
  },
);
