import { Role } from '@/lib/auth/roles';
import { captureDefinition } from '@/lib/engagement/assisted';
import { idParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Survey definition for assisted capture on a promoter device',
    description: 'The pinned survey version(s) (two with an A/B experiment) and the session dates, for someone with the `operate` grant. The device stores them to keep working offline.',
    access: [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER],
    params: idParams,
  },
  async ({ user, params }) => captureDefinition(user, params.id),
);
