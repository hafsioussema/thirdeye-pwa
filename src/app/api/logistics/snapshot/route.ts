import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getSnapshot } from '@/lib/logistics/assets';
import { snapshotResponse } from '@/lib/logistics/schemas';

export const GET = route(
  {
    summary: 'Everything the logistics pages show, for working offline',
    description: 'Pieces (retired too), places (archived too) and each piece\'s history. The app keeps it on the phone and removes it at logout.',
    access: [Role.COMPANY],
    response: snapshotResponse,
  },
  async ({ user }) => getSnapshot(user),
);
