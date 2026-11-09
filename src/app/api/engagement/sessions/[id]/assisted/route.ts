import { Role } from '@/lib/auth/roles';
import { syncAssisted } from '@/lib/engagement/assisted';
import { assistedBody, idParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Upload answers typed by a promoter (possibly offline)',
    description:
      'Up to 50 entries. Idempotent per `entryId` (`duplicate` on a retry). Each entry keeps the survey version it answered and is checked against the session window; a rejected entry says why and never blocks the others. ' +
      'Assisted answers never issue or promise a coupon (`couponOutcome: none_assisted`).',
    access: [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER],
    params: idParams,
    body: assistedBody,
    limit: { name: 'engagement-assisted', max: 30, windowSec: 60 },
  },
  async ({ user, params, body }) => syncAssisted(user, params.id, body.entries),
);
