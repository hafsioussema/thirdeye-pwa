import { Role } from '@/lib/auth/roles';
import { experimentResults } from '@/lib/engagement/experiments';
import { idParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'A/B results of a session (brand only)',
    description:
      'Both variants side by side with the counts behind every rate. The difference is B minus A, in percentage points and rating points, shown only when both sides have data. ' +
      'No significance is computed: `smallSample` is true under 30 responses in a variant. 404 `NO_EXPERIMENT` when the session has none.',
    access: [Role.COMPANY],
    params: idParams,
  },
  async ({ user, params }) => experimentResults(user, params.id),
);
