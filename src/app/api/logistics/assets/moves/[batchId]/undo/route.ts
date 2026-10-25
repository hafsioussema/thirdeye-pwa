import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { undoMoves } from '@/lib/logistics/assets';
import { batchParams, undoResponse } from '@/lib/logistics/schemas';

export const POST = route(
  {
    summary: 'Undo a scan session',
    description:
      'Within 15 minutes (409 `UNDO_EXPIRED` after): each piece goes back where it came from, unless it was moved or retired since (then it is in `skipped`). 404 for a session that is not the caller\'s.',
    access: [Role.COMPANY],
    params: batchParams,
    response: undoResponse,
  },
  async ({ user, params }) => undoMoves(user, params.batchId),
);
