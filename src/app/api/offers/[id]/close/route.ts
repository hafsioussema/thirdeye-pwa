import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams, offerResponse } from '@/lib/offers/schemas';
import { closeOffer } from '@/lib/offers/service';

export const POST = route(
  {
    summary: 'Close a job offer',
    description: 'Atomically changes an OPEN offer to CLOSED.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: offerResponse,
  },
  async ({ user, params }) => closeOffer(user, params.id),
);
