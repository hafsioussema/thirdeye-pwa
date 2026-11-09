import { Role } from '@/lib/auth/roles';
import { addGrant, listGrants } from '@/lib/engagement/access';
import { grantBody, idParams } from '@/lib/engagement/schemas';
import { created, route } from '@/lib/http/route';

export const GET = route({ summary: 'Who has access to a session', access: [Role.COMPANY], params: idParams }, async ({ user, params }) => listGrants(user, params.id));

export const POST = route(
  {
    summary: 'Grant a person access to a session',
    description:
      'By e-mail, to an existing hired promoter or project manager (`operate`, `redeem`), or to the hypermarket that owns the stand (`redeem` only). ' +
      'A role alone never gives access. The answer is the same 404 for unknown and ineligible accounts.',
    access: [Role.COMPANY],
    params: idParams,
    body: grantBody,
    status: 201,
    limit: { name: 'engagement-grant', max: 30, windowSec: 60 },
  },
  async ({ user, params, body }) => created(await addGrant(user, params.id, body)),
);
